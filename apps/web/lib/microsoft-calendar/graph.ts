import {
  CalendarProviderError,
  type AppointmentEventClient,
  type CalendarBusyInterval,
  type CalendarEvent,
  type CalendarEventInput,
} from "../../platform/calendar/provider.ts";

const GRAPH = "https://graph.microsoft.com/v1.0";
/** A private property that ties an Outlook event to its appointment. */
const PROPERTY_ID =
  "String {6f1d6f3e-52d1-4b8b-9a53-6c3e0a1b7d21} Name systemcraftAppointment";
const MAX_PAGES = 10;

/** Microsoft rejected the access token. */
export class GraphAuthError extends Error {
  constructor() {
    super("Microsoft rejected the saved sign-in.");
    this.name = "GraphAuthError";
  }
}

export type GraphFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{ status: number; json(): Promise<unknown> }>;

const defaultFetch: GraphFetch = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });

async function call(
  token: string,
  doFetch: GraphFetch,
  method: string,
  url: string,
  options: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: Record<string, unknown> }> {
  // The bearer token only ever goes to Graph, even for a paged link.
  if (url.startsWith("http") && !url.startsWith(`${GRAPH}/`)) {
    throw new CalendarProviderError(
      "provider_error",
      "Unexpected Outlook address.",
    );
  }
  let response;
  try {
    response = await doFetch(url.startsWith("http") ? url : `${GRAPH}${url}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        prefer: 'outlook.timezone="UTC"',
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new CalendarProviderError(
      "unavailable",
      "Outlook couldn't be reached.",
    );
  }
  if (response.status === 401) throw new GraphAuthError();
  if (response.status === 429 || response.status >= 500) {
    throw new CalendarProviderError(
      "unavailable",
      "Outlook is busy; try again.",
    );
  }
  const data =
    response.status === 204
      ? {}
      : ((await response.json().catch(() => ({}))) as Record<string, unknown>);
  return { status: response.status, data };
}

function utcIso(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const text = /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export type GraphCalendarEntry = {
  id: string;
  name: string;
  readOnly: boolean;
};

export async function listGraphCalendars(
  token: string,
  doFetch: GraphFetch = defaultFetch,
): Promise<GraphCalendarEntry[]> {
  const out: GraphCalendarEntry[] = [];
  let url: string | null = "/me/calendars?$select=id,name,canEdit&$top=50";
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const { status, data } = await call(token, doFetch, "GET", url);
    if (status === 403) throw new GraphAuthError();
    if (status >= 300)
      throw new CalendarProviderError(
        "provider_error",
        "Outlook calendars couldn't be listed.",
      );
    for (const entry of (data["value"] as
      Record<string, unknown>[] | undefined) ?? []) {
      if (typeof entry["id"] !== "string") continue;
      out.push({
        id: entry["id"],
        name:
          typeof entry["name"] === "string" && entry["name"]
            ? entry["name"]
            : "Calendar",
        readOnly: entry["canEdit"] === false,
      });
    }
    url =
      typeof data["@odata.nextLink"] === "string"
        ? data["@odata.nextLink"]
        : null;
  }
  return out;
}

export async function graphProfile(
  token: string,
  doFetch: GraphFetch = defaultFetch,
): Promise<{ id: string; label: string }> {
  const { status, data } = await call(
    token,
    doFetch,
    "GET",
    "/me?$select=id,mail,userPrincipalName,displayName",
  );
  if (status >= 300 || typeof data["id"] !== "string") {
    throw new CalendarProviderError(
      "provider_error",
      "Outlook account couldn't be identified.",
    );
  }
  const label = [
    data["mail"],
    data["userPrincipalName"],
    data["displayName"],
  ].find(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  return { id: data["id"], label: label ?? "Outlook" };
}

/** Busy time across calendars. Free and "working elsewhere" never block. */
export async function graphBusy(
  token: string,
  calendarIds: string[],
  from: string,
  to: string,
  doFetch: GraphFetch = defaultFetch,
): Promise<CalendarBusyInterval[]> {
  const out: CalendarBusyInterval[] = [];
  for (const id of calendarIds) {
    let url: string | null =
      `/me/calendars/${encodeURIComponent(id)}/calendarView?startDateTime=${encodeURIComponent(from)}&endDateTime=${encodeURIComponent(to)}&$select=start,end,showAs,isCancelled&$top=100`;
    for (let page = 0; url; page++) {
      if (page >= MAX_PAGES)
        throw new CalendarProviderError(
          "unavailable",
          "Outlook returned too many events.",
        );
      const { status, data } = await call(token, doFetch, "GET", url);
      if (status >= 300)
        throw new CalendarProviderError(
          "unavailable",
          "Outlook busy time couldn't be read.",
        );
      for (const item of (data["value"] as
        Record<string, unknown>[] | undefined) ?? []) {
        if (item["isCancelled"] === true) continue;
        if (item["showAs"] === "free" || item["showAs"] === "workingElsewhere")
          continue;
        const start = utcIso(
          (item["start"] as Record<string, unknown> | undefined)?.["dateTime"],
        );
        const end = utcIso(
          (item["end"] as Record<string, unknown> | undefined)?.["dateTime"],
        );
        // An event we can't place must not read as free time.
        if (!start || !end) {
          throw new CalendarProviderError(
            "unavailable",
            "Outlook returned an unreadable event.",
          );
        }
        out.push({ start, end });
      }
      url =
        typeof data["@odata.nextLink"] === "string"
          ? data["@odata.nextLink"]
          : null;
    }
  }
  return out;
}

function toEvent(
  data: Record<string, unknown>,
  requestedMeeting: boolean,
): CalendarEvent {
  const online = data["onlineMeeting"] as
    Record<string, unknown> | null | undefined;
  const joinUrl =
    typeof online?.["joinUrl"] === "string" ? online["joinUrl"] : null;
  return {
    id: String(data["id"] ?? ""),
    revision: String(data["@odata.etag"] ?? data["changeKey"] ?? ""),
    start: utcIso(
      (data["start"] as Record<string, unknown> | undefined)?.["dateTime"],
    ),
    end: utcIso(
      (data["end"] as Record<string, unknown> | undefined)?.["dateTime"],
    ),
    conferenceUrl: joinUrl,
    meetingRequestId: null,
    conferenceStatus: joinUrl
      ? "success"
      : requestedMeeting
        ? "failure"
        : "none",
  };
}

const APPOINTMENT_KEY = /^[0-9a-f]{32}$/i;

/** Events on one Outlook calendar. A Teams link is requested for remote meetings. */
export function graphEvents(
  token: string,
  calendarId: string,
  doFetch: GraphFetch = defaultFetch,
): AppointmentEventClient {
  const calendarPath = `/me/calendars/${encodeURIComponent(calendarId)}`;
  const byAppointment = async (key: string) => {
    const filter = `singleValueExtendedProperties/Any(ep: ep/id eq '${PROPERTY_ID}' and ep/value eq '${key}')`;
    const { status, data } = await call(
      token,
      doFetch,
      "GET",
      `${calendarPath}/events?$filter=${encodeURIComponent(filter)}&$expand=${encodeURIComponent(`singleValueExtendedProperties($filter=id eq '${PROPERTY_ID}')`)}&$top=1`,
    );
    if (status >= 300)
      throw new CalendarProviderError(
        "provider_error",
        "Outlook event couldn't be looked up.",
      );
    return (
      ((data["value"] as Record<string, unknown>[] | undefined) ?? [])[0] ??
      null
    );
  };
  const body = (event: Partial<CalendarEventInput>) => ({
    ...(event.title !== undefined ? { subject: event.title } : {}),
    ...(event.description !== undefined
      ? { body: { contentType: "text", content: event.description ?? "" } }
      : {}),
    ...(event.location !== undefined
      ? { location: { displayName: event.location ?? "" } }
      : {}),
    ...(event.start
      ? {
          start: {
            dateTime: event.start.dateTime.replace(/Z$/, ""),
            timeZone: "UTC",
          },
        }
      : {}),
    ...(event.end
      ? {
          end: {
            dateTime: event.end.dateTime.replace(/Z$/, ""),
            timeZone: "UTC",
          },
        }
      : {}),
    ...(event.attendees
      ? {
          attendees: event.attendees.map((attendee) => ({
            emailAddress: {
              address: attendee.email,
              name: attendee.displayName ?? attendee.email,
            },
            type: "required",
          })),
        }
      : {}),
  });
  return {
    // Outlook assigns its own ids; this key finds the event again by its property.
    eventIdForAppointment: (appointmentId) => appointmentId.replace(/-/g, ""),
    async createEvent(input) {
      const key = input.id ?? crypto.randomUUID().replace(/-/g, "");
      if (await byAppointment(key))
        throw new CalendarProviderError(
          "already_exists",
          "Event already exists.",
        );
      const wantsMeeting = Boolean(input.meetingRequestId);
      const { status, data } = await call(
        token,
        doFetch,
        "POST",
        `${calendarPath}/events`,
        {
          body: {
            ...body(input),
            transactionId: key,
            singleValueExtendedProperties: [{ id: PROPERTY_ID, value: key }],
            ...(wantsMeeting
              ? {
                  isOnlineMeeting: true,
                  onlineMeetingProvider: "teamsForBusiness",
                }
              : {}),
          },
        },
      );
      if (status === 409)
        throw new CalendarProviderError(
          "already_exists",
          "Event already exists.",
        );
      if (status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "Outlook event couldn't be created.",
        );
      return toEvent(data, wantsMeeting);
    },
    async getEvent(id) {
      if (APPOINTMENT_KEY.test(id)) {
        const found = await byAppointment(id);
        if (!found)
          throw new CalendarProviderError("not_found", "Event not found.");
        return toEvent(found, false);
      }
      const { status, data } = await call(
        token,
        doFetch,
        "GET",
        `/me/events/${encodeURIComponent(id)}`,
      );
      if (status === 404)
        throw new CalendarProviderError("not_found", "Event not found.");
      if (status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "Outlook event couldn't be read.",
        );
      return toEvent(data, false);
    },
    async patchEvent(id, patch, ifMatch) {
      const { status, data } = await call(
        token,
        doFetch,
        "PATCH",
        `/me/events/${encodeURIComponent(id)}`,
        {
          body: body(patch),
          headers: ifMatch ? { "if-match": ifMatch } : {},
        },
      );
      if (status === 412)
        throw new CalendarProviderError(
          "version_conflict",
          "The event changed.",
        );
      if (status === 404)
        throw new CalendarProviderError("not_found", "Event not found.");
      if (status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "Outlook event couldn't be updated.",
        );
      return toEvent(data, false);
    },
    async deleteEvent(id, ifMatch) {
      const { status } = await call(
        token,
        doFetch,
        "DELETE",
        `/me/events/${encodeURIComponent(id)}`,
        {
          headers: ifMatch ? { "if-match": ifMatch } : {},
        },
      );
      if (status === 404) return "notFound";
      if (status === 412)
        throw new CalendarProviderError(
          "version_conflict",
          "The event changed.",
        );
      if (status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "Outlook event couldn't be deleted.",
        );
      return "deleted";
    },
  };
}
