import "server-only";
import * as z from "zod";
import {
  CalendarProviderError,
  type CalendarProviderErrorKind,
} from "@/platform/calendar/provider";

// Google Calendar REST endpoints verified against
// https://developers.google.com/workspace/calendar/api/v3/reference.
const CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";
const REQUEST_TIMEOUT_MS = 10_000;

export type GoogleCalendarFetch = typeof fetch;

/**
 * A Calendar API failure. Messages are sanitized: Google's short error code
 * only, never response bodies, tokens, or visitor details.
 */
function providerErrorKind(status: number): CalendarProviderErrorKind {
  if (status === 404) return "not_found";
  if (status === 409) return "already_exists";
  if (status === 412) return "version_conflict";
  if (status === 0 || status === 429 || status >= 500) return "unavailable";
  return "provider_error";
}

export class GoogleCalendarApiError extends CalendarProviderError {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null) {
    super(providerErrorKind(status), message);
    this.name = "GoogleCalendarApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Provider error codes Google documents for the Calendar API (HTTP-level
 * `error.status`, legacy `errors[].reason`, or bare string `error`). Only
 * these may surface — via the error's `code` field; messages never include
 * any provider text.
 */
const KNOWN_CALENDAR_ERROR_CODES = new Set([
  "notFound",
  "gone",
  "invalid",
  "forbidden",
  "rateLimitExceeded",
  "quotaExceeded",
  "backendError",
  "INVALID",
  "NOT_FOUND",
  "PERMISSION_DENIED",
  "RESOURCE_EXHAUSTED",
  "FAILED_PRECONDITION",
  "ABORTED",
  "DEADLINE_EXCEEDED",
  "INTERNAL",
  "UNAVAILABLE",
]);

const googleErrorBodySchema = z.object({
  error: z.union([
    z.object({
      status: z.string().max(64).optional(),
      errors: z
        .array(z.object({ reason: z.string().max(64).optional() }))
        .optional(),
    }),
    z.string().max(64),
  ]),
});

function knownErrorCode(value: string | undefined | null): string | null {
  return value && KNOWN_CALENDAR_ERROR_CODES.has(value) ? value : null;
}

function apiErrorFromResponse(
  status: number,
  body: unknown,
): GoogleCalendarApiError {
  let code: string | null = null;
  const parsed = googleErrorBodySchema.safeParse(body);
  if (parsed.success) {
    if (typeof parsed.data.error === "string") {
      code = knownErrorCode(parsed.data.error);
    } else {
      code =
        knownErrorCode(parsed.data.error.status) ??
        parsed.data.error.errors
          ?.map((entry) => knownErrorCode(entry.reason))
          .find(Boolean) ??
        null;
    }
  }
  // Messages are fixed local text plus the numeric HTTP status; provider
  // text never enters them (an allowlisted code is exposed via `code`).
  return new GoogleCalendarApiError(
    `Google Calendar request failed (HTTP ${status}).`,
    status,
    code,
  );
}

async function calendarRequest(
  fetchImpl: GoogleCalendarFetch,
  path: string,
  accessToken: string,
  init: {
    method: "POST" | "PATCH" | "DELETE" | "GET";
    query?: URLSearchParams;
    body?: string;
    headers?: Record<string, string>;
  },
): Promise<{ status: number; body: unknown }> {
  const url = new URL(`${CALENDAR_API_BASE}${path}`);
  if (init.query) url.search = init.query.toString();
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: init.method,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers ?? {}),
        authorization: `Bearer ${accessToken}`,
      },
      ...(init.body ? { body: init.body } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Network and timeout failures must never leak their raw cause.
    throw new GoogleCalendarApiError(
      "Google Calendar did not respond.",
      0,
      null,
    );
  }
  const raw = await response.text().catch(() => "");
  let body: unknown = null;
  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = null;
    }
  }
  if (!response.ok) {
    throw apiErrorFromResponse(response.status, body);
  }
  return { status: response.status, body };
}

// ---------------------------------------------------------------------------
// freeBusy

const freeBusyResponseSchema = z.object({
  calendars: z.record(
    z.string(),
    z.object({
      busy: z.array(
        z
          .object({
            start: z.iso.datetime({ offset: true }),
            end: z.iso.datetime({ offset: true }),
          })
          .refine(({ start, end }) => new Date(end) > new Date(start), {
            error: "A busy interval must end after it starts.",
          }),
      ),
      // Any entry shape is accepted; a non-empty array itself is the failure
      // signal, so provider-controlled contents are never interpreted.
      errors: z.array(z.unknown()).optional(),
    }),
  ),
});

export type GoogleBusyInterval = {
  start: string;
  end: string;
};

/**
 * The calendar's busy intervals for the window. Fail-closed: any thrown error
 * (API error, per-calendar `errors`, malformed data, network trouble) must be
 * treated by callers as "unavailable", never as an empty (free) calendar.
 */
export async function fetchGoogleFreeBusy(input: {
  accessToken: string;
  calendarId: string;
  timeMin: string;
  timeMax: string;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<GoogleBusyInterval[]> {
  const response = await calendarRequest(
    input.fetchImpl ?? fetch,
    "/freeBusy",
    input.accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        timeMin: input.timeMin,
        timeMax: input.timeMax,
        items: [{ id: input.calendarId }],
      }),
    },
  );
  const parsed = freeBusyResponseSchema.safeParse(response.body);
  const entry = parsed.success
    ? parsed.data.calendars[input.calendarId]
    : undefined;
  if (!entry) {
    throw new GoogleCalendarApiError(
      "Google Calendar returned an unexpected free/busy response.",
      response.status,
      null,
    );
  }
  // Fail closed on any per-calendar error report, with or without a
  // `reason`; provider-controlled reason text never enters the message.
  if (entry.errors?.length) {
    throw new GoogleCalendarApiError(
      `Google Calendar reported a free/busy error (HTTP ${response.status}).`,
      response.status,
      null,
    );
  }
  return entry.busy;
}

// ---------------------------------------------------------------------------
// Events

export type GoogleCalendarEventInput = {
  /** Explicit id for idempotent creation; base32hex characters, 5–1024 long. */
  id?: string | null;
  summary: string;
  description?: string | null;
  location?: string | null;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
  attendees?: Array<{ email: string; displayName?: string }>;
  /** Set to create a Meet conference; must be unique per creation attempt. */
  conferenceRequestId?: string | null;
};

export type GoogleCalendarEventPatch = Partial<GoogleCalendarEventInput>;

export type GoogleConferenceStatus = "none" | "pending" | "success" | "failure";

export type GoogleCalendarEvent = {
  id: string;
  etag: string;
  start: string | null;
  end: string | null;
  meetLink: string | null;
  conferenceRequestId: string | null;
  conferenceStatus: GoogleConferenceStatus;
};

const eventSchema = z.object({
  id: z.string().min(1),
  // Conditional writes (If-Match) need the current version: a response
  // without an ETag fails closed instead of permitting an unconditional
  // mutation.
  etag: z.string().min(1),
  start: z.object({ dateTime: z.string().optional() }).optional(),
  end: z.object({ dateTime: z.string().optional() }).optional(),
  hangoutLink: z.string().optional(),
  conferenceData: z
    .object({
      createRequest: z
        .object({
          requestId: z.string().optional(),
          status: z.object({ statusCode: z.string().optional() }).optional(),
        })
        .optional(),
      entryPoints: z
        .array(
          z.object({
            entryPointType: z.string(),
            uri: z.string().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

function parseEvent(body: unknown): GoogleCalendarEvent {
  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    throw new GoogleCalendarApiError(
      "Google Calendar returned an unexpected event response.",
      200,
      null,
    );
  }
  const { id, etag, start, end, hangoutLink, conferenceData } = parsed.data;
  const videoEntryPoint = conferenceData?.entryPoints?.find(
    (entryPoint) => entryPoint.entryPointType === "video",
  );
  return {
    id,
    etag,
    start: start?.dateTime ?? null,
    end: end?.dateTime ?? null,
    meetLink: hangoutLink ?? videoEntryPoint?.uri ?? null,
    conferenceRequestId: conferenceData?.createRequest?.requestId ?? null,
    conferenceStatus: conferenceStatus(conferenceData, !!videoEntryPoint),
  };
}

function conferenceStatus(
  conferenceData: z.infer<typeof eventSchema>["conferenceData"],
  hasVideo: boolean,
): GoogleCalendarEvent["conferenceStatus"] {
  if (!conferenceData) return "none";
  const statusCode = conferenceData.createRequest?.status?.statusCode;
  if (
    statusCode === "success" ||
    statusCode === "failure" ||
    statusCode === "pending"
  ) {
    return statusCode;
  }
  return hasVideo ? "success" : "pending";
}

function eventRequestBody(event: GoogleCalendarEventInput): string {
  const body: Record<string, unknown> = {
    summary: event.summary,
    start: { dateTime: event.start.dateTime, timeZone: event.start.timeZone },
    end: { dateTime: event.end.dateTime, timeZone: event.end.timeZone },
  };
  if (event.id) body.id = event.id;
  if (event.description != null) body.description = event.description;
  if (event.location != null) body.location = event.location;
  if (event.attendees) body.attendees = event.attendees;
  if (event.conferenceRequestId) {
    body.conferenceData = {
      createRequest: {
        requestId: event.conferenceRequestId,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }
  return JSON.stringify(body);
}

function eventPatchBody(event: GoogleCalendarEventPatch): string {
  const body: Record<string, unknown> = {};
  if (event.summary !== undefined) body.summary = event.summary;
  if (event.description !== undefined) body.description = event.description;
  if (event.start !== undefined) {
    body.start = {
      dateTime: event.start.dateTime,
      timeZone: event.start.timeZone,
    };
  }
  if (event.end !== undefined) {
    body.end = { dateTime: event.end.dateTime, timeZone: event.end.timeZone };
  }
  if (event.attendees !== undefined) body.attendees = event.attendees;
  if (event.conferenceRequestId) {
    body.conferenceData = {
      createRequest: {
        requestId: event.conferenceRequestId,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }
  return JSON.stringify(body);
}

function eventPath(calendarId: string, eventId?: string): string {
  const calendar = encodeURIComponent(calendarId);
  return eventId === undefined
    ? `/calendars/${calendar}/events`
    : `/calendars/${calendar}/events/${encodeURIComponent(eventId)}`;
}

/** Creating a Meet conference is asynchronous; `meetLink` may be null at first. */
export async function createGoogleCalendarEvent(input: {
  accessToken: string;
  calendarId: string;
  event: GoogleCalendarEventInput;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<GoogleCalendarEvent> {
  const response = await calendarRequest(
    input.fetchImpl ?? fetch,
    eventPath(input.calendarId),
    input.accessToken,
    {
      method: "POST",
      query: new URLSearchParams({
        sendUpdates: "all",
        conferenceDataVersion: "1",
      }),
      body: eventRequestBody(input.event),
    },
  );
  return parseEvent(response.body);
}

/**
 * Conditional writes are mandatory: an ETag-less PATCH or DELETE would be
 * unconditional and could overwrite a remote change. Reject before any
 * request is issued.
 */
function requireIfMatch(ifMatch: string | null | undefined): string {
  if (!ifMatch || ifMatch.trim().length === 0) {
    throw new Error(
      "A Calendar event write requires the event's current ETag.",
    );
  }
  return ifMatch;
}

export async function updateGoogleCalendarEvent(input: {
  accessToken: string;
  calendarId: string;
  eventId: string;
  event: GoogleCalendarEventPatch;
  /** Conditional update: only applies while the event is at this version. */
  ifMatch?: string | null;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<GoogleCalendarEvent> {
  const ifMatch = requireIfMatch(input.ifMatch);
  const response = await calendarRequest(
    input.fetchImpl ?? fetch,
    eventPath(input.calendarId, input.eventId),
    input.accessToken,
    {
      method: "PATCH",
      query: new URLSearchParams({
        sendUpdates: "all",
        conferenceDataVersion: "1",
      }),
      headers: { "if-match": ifMatch },
      body: eventPatchBody(input.event),
    },
  );
  return parseEvent(response.body);
}

/**
 * Deleting a missing event is not an error: the event was already removed
 * (by the owner or a concurrent cancel).
 */
export async function deleteGoogleCalendarEvent(input: {
  accessToken: string;
  calendarId: string;
  eventId: string;
  /** Conditional delete: only applies while the event is at this version. */
  ifMatch?: string | null;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<"deleted" | "notFound"> {
  const ifMatch = requireIfMatch(input.ifMatch);
  try {
    await calendarRequest(
      input.fetchImpl ?? fetch,
      eventPath(input.calendarId, input.eventId),
      input.accessToken,
      {
        method: "DELETE",
        query: new URLSearchParams({ sendUpdates: "all" }),
        headers: { "if-match": ifMatch },
      },
    );
    return "deleted";
  } catch (error) {
    if (
      error instanceof GoogleCalendarApiError &&
      (error.status === 404 || error.status === 410)
    ) {
      return "notFound";
    }
    throw error;
  }
}

/** Reads an event back, e.g. to resolve a Meet conference that was pending. */
export async function getGoogleCalendarEvent(input: {
  accessToken: string;
  calendarId: string;
  eventId: string;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<GoogleCalendarEvent> {
  const response = await calendarRequest(
    input.fetchImpl ?? fetch,
    eventPath(input.calendarId, input.eventId),
    input.accessToken,
    { method: "GET" },
  );
  return parseEvent(response.body);
}

// ---------------------------------------------------------------------------
// calendarList

const calendarListSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        summary: z.string().optional(),
        summaryOverride: z.string().optional(),
        timeZone: z.string().optional(),
        accessRole: z.enum(["freeBusyReader", "reader", "writer", "owner"]),
        deleted: z.boolean().optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

export type GoogleCalendarListEntry = {
  id: string;
  name: string;
  timeZone: string | null;
  /** True unless the account owns the calendar, which is what event creation needs. */
  readOnly: boolean;
};

const CALENDAR_LIST_MAX_PAGES = 3;

/**
 * The calendars the connected account is subscribed to. Needs the
 * `calendar.calendarlist.readonly` scope; connections made before it was
 * requested get a 403 here, which callers turn into a reconnect prompt.
 */
export async function listGoogleCalendars(input: {
  accessToken: string;
  fetchImpl?: GoogleCalendarFetch;
}): Promise<GoogleCalendarListEntry[]> {
  const entries: GoogleCalendarListEntry[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < CALENDAR_LIST_MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ maxResults: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await calendarRequest(
      input.fetchImpl ?? fetch,
      "/users/me/calendarList",
      input.accessToken,
      { method: "GET", query },
    );
    const parsed = calendarListSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new GoogleCalendarApiError(
        "Google Calendar returned an unexpected calendar list.",
        response.status,
        null,
      );
    }
    for (const item of parsed.data.items) {
      if (item.deleted) continue;
      entries.push({
        id: item.id,
        name: item.summaryOverride ?? item.summary ?? item.id,
        timeZone: item.timeZone ?? null,
        readOnly: item.accessRole !== "owner",
      });
    }
    pageToken = parsed.data.nextPageToken;
    if (!pageToken) break;
  }
  return entries;
}
