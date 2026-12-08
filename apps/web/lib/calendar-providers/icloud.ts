import {
  CalendarProviderError,
  type AppointmentEventClient,
  type CalendarBusyInterval,
  type CalendarEvent,
  type CalendarEventInput,
  type CalendarEventPatch,
} from "../../platform/calendar/provider.ts";
import { icsBusyIntervals } from "./ics.ts";
import { decodeXml, escapeXml, has, inner, multistatus } from "./xml-lite.ts";

const CALDAV_ORIGIN = "https://caldav.icloud.com";

/** Apple refused the Apple ID or app-specific password. */
export class IcloudAuthError extends Error {
  constructor() {
    super("Apple didn't accept that Apple ID and app-specific password.");
    this.name = "IcloudAuthError";
  }
}

export type IcloudFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export type IcloudAccount = { appleId: string; appPassword: string };

/** Only Apple's own hosts are ever called, so a hostile href can't redirect us. */
function trusted(url: string, base?: string): string {
  const parsed = new URL(url, base ?? CALDAV_ORIGIN);
  if (
    parsed.protocol !== "https:" ||
    !/(^|\.)icloud\.com$/i.test(parsed.hostname)
  ) {
    throw new CalendarProviderError(
      "provider_error",
      "Unexpected iCloud address.",
    );
  }
  return parsed.toString();
}

function basic(account: IcloudAccount): string {
  return `Basic ${Buffer.from(`${account.appleId}:${account.appPassword}`).toString("base64")}`;
}

async function dav(
  account: IcloudAccount,
  doFetch: IcloudFetch,
  method: string,
  url: string,
  options: {
    body?: string;
    depth?: "0" | "1";
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    authorization: basic(account),
    "content-type": "application/xml; charset=utf-8",
    ...(options.depth ? { depth: options.depth } : {}),
    ...options.headers,
  };
  let response;
  try {
    response = await doFetch(trusted(url), {
      method,
      headers,
      body: options.body,
    });
  } catch {
    throw new CalendarProviderError(
      "unavailable",
      "iCloud couldn't be reached.",
    );
  }
  if (response.status === 401 || response.status === 403)
    throw new IcloudAuthError();
  return response;
}

const PROP = (inside: string) =>
  `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${inside}</d:prop></d:propfind>`;

export type IcloudCalendarEntry = {
  /** Absolute collection URL, used as the stored external id. */
  url: string;
  name: string;
  color: string | null;
  readOnly: boolean;
};

/** Finds the account's calendar home and checks the credentials in one go. */
export async function discoverIcloudHome(
  account: IcloudAccount,
  doFetch: IcloudFetch = fetch as unknown as IcloudFetch,
): Promise<string> {
  const root = await dav(account, doFetch, "PROPFIND", `${CALDAV_ORIGIN}/`, {
    depth: "0",
    body: PROP("<d:current-user-principal/>"),
  });
  if (root.status >= 300)
    throw new CalendarProviderError(
      "provider_error",
      "iCloud discovery failed.",
    );
  const principalHref = inner(
    inner(await root.text(), "current-user-principal") ?? "",
    "href",
  );
  if (!principalHref)
    throw new CalendarProviderError(
      "provider_error",
      "iCloud discovery failed.",
    );
  const principal = trusted(decodeXml(principalHref.trim()));
  const homeResponse = await dav(account, doFetch, "PROPFIND", principal, {
    depth: "0",
    body: PROP("<c:calendar-home-set/>"),
  });
  const homeHref = inner(
    inner(await homeResponse.text(), "calendar-home-set") ?? "",
    "href",
  );
  if (!homeHref)
    throw new CalendarProviderError(
      "provider_error",
      "iCloud discovery failed.",
    );
  return trusted(decodeXml(homeHref.trim()), principal);
}

export async function listIcloudCalendars(
  account: IcloudAccount,
  homeUrl: string,
  doFetch: IcloudFetch = fetch as unknown as IcloudFetch,
): Promise<IcloudCalendarEntry[]> {
  const response = await dav(account, doFetch, "PROPFIND", homeUrl, {
    depth: "1",
    body: PROP(
      "<d:displayname/><d:resourcetype/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/>",
    ),
  });
  if (response.status >= 300)
    throw new CalendarProviderError(
      "provider_error",
      "iCloud calendars couldn't be listed.",
    );
  const entries: IcloudCalendarEntry[] = [];
  for (const item of multistatus(await response.text())) {
    const type = inner(item.xml, "resourcetype") ?? "";
    if (!has(type, "calendar")) continue;
    const components =
      inner(item.xml, "supported-calendar-component-set") ?? "";
    // Reminder lists and other non-event collections aren't calendars here.
    if (components && !/name="VEVENT"/i.test(components)) continue;
    const privileges = inner(item.xml, "current-user-privilege-set");
    const canWrite =
      privileges === null ||
      has(privileges, "write") ||
      has(privileges, "all") ||
      has(privileges, "bind");
    entries.push({
      url: trusted(item.href, homeUrl),
      name:
        decodeXml(inner(item.xml, "displayname") ?? "").trim() || "Calendar",
      color: decodeXml(inner(item.xml, "calendar-color") ?? "").trim() || null,
      readOnly: !canWrite,
    });
  }
  return entries;
}

function utc(date: string): string {
  return new Date(date)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

export async function icloudBusy(
  account: IcloudAccount,
  calendarUrls: string[],
  from: string,
  to: string,
  doFetch: IcloudFetch = fetch as unknown as IcloudFetch,
): Promise<CalendarBusyInterval[]> {
  const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(from)}" end="${utc(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  const all: CalendarBusyInterval[] = [];
  for (const url of calendarUrls) {
    const response = await dav(account, doFetch, "REPORT", url, {
      depth: "1",
      body,
    });
    if (response.status >= 300) {
      throw new CalendarProviderError(
        "unavailable",
        "iCloud busy time couldn't be read.",
      );
    }
    // Every event comes back as its own VCALENDAR; stitch them for the reader.
    const calendars = multistatus(await response.text())
      .map((item) => decodeXml(inner(item.xml, "calendar-data") ?? ""))
      .filter(Boolean);
    for (const text of calendars) all.push(...icsBusyIntervals(text, from, to));
  }
  return all;
}

function buildIcs(
  id: string,
  event: CalendarEventInput,
  sequence: number,
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//systemcraft//calendar//EN",
    "BEGIN:VEVENT",
    `UID:${id}`,
    `DTSTAMP:${utc(new Date().toISOString())}`,
    `SEQUENCE:${sequence}`,
    `DTSTART:${utc(event.start.dateTime)}`,
    `DTEND:${utc(event.end.dateTime)}`,
    `SUMMARY:${escapeText(event.title)}`,
  ];
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  for (const attendee of event.attendees ?? []) {
    const name = attendee.displayName
      ? `;CN=${JSON.stringify(attendee.displayName.replace(/["\r\n]/g, ""))}`
      : "";
    lines.push(
      `ATTENDEE${name};RSVP=TRUE:mailto:${attendee.email.replace(/[\r\n\s]/g, "")}`,
    );
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[,;]/g, (m) => `\\${m}`);
}

function readIcs(text: string): {
  event: CalendarEventInput;
  sequence: number;
} {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const get = (name: string) =>
    new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, "im").exec(unfolded)?.[1]?.trim() ??
    "";
  const unescape = (value: string) =>
    value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  const iso = (value: string) => {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : "";
  };
  const attendees = [
    ...unfolded.matchAll(/^ATTENDEE(;[^:]*)?:mailto:(.+)$/gim),
  ].map((entry) => ({
    email: (entry[2] ?? "").trim(),
    displayName: /CN="?([^";:]+)"?/i.exec(entry[1] ?? "")?.[1],
  }));
  return {
    sequence: Number(get("SEQUENCE")) || 0,
    event: {
      title: unescape(get("SUMMARY")),
      description: unescape(get("DESCRIPTION")) || null,
      location: unescape(get("LOCATION")) || null,
      start: { dateTime: iso(get("DTSTART")) },
      end: { dateTime: iso(get("DTEND")) },
      attendees,
    },
  };
}

/**
 * Events on one iCloud calendar. iCloud has no conferencing: a request for a
 * meeting link answers "failure", which the booking flow treats as "this
 * calendar can't host that meeting".
 */
export function icloudEvents(
  account: IcloudAccount,
  calendarUrl: string,
  doFetch: IcloudFetch = fetch as unknown as IcloudFetch,
): AppointmentEventClient {
  const resource = (id: string) =>
    `${calendarUrl.replace(/\/$/, "")}/${id}.ics`;
  const toEvent = (
    id: string,
    etag: string,
    parsed: CalendarEventInput,
    conferenceStatus: CalendarEvent["conferenceStatus"],
  ): CalendarEvent => ({
    id,
    revision: etag,
    start: parsed.start.dateTime || null,
    end: parsed.end.dateTime || null,
    conferenceUrl: null,
    meetingRequestId: null,
    conferenceStatus,
  });
  const fetchOne = async (id: string) => {
    const response = await dav(account, doFetch, "GET", resource(id), {
      headers: { accept: "text/calendar" },
    });
    if (response.status === 404)
      throw new CalendarProviderError("not_found", "Event not found.");
    if (response.status >= 300)
      throw new CalendarProviderError(
        "provider_error",
        "iCloud event couldn't be read.",
      );
    return {
      text: await response.text(),
      etag: response.headers.get("etag") ?? "",
    };
  };
  return {
    eventIdForAppointment: (appointmentId) => appointmentId,
    async createEvent(input) {
      const id = input.id ?? crypto.randomUUID();
      const response = await dav(account, doFetch, "PUT", resource(id), {
        body: buildIcs(id, input, 0),
        headers: {
          "content-type": "text/calendar; charset=utf-8",
          "if-none-match": "*",
        },
      });
      if (response.status === 412)
        throw new CalendarProviderError(
          "already_exists",
          "Event already exists.",
        );
      if (response.status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "iCloud event couldn't be created.",
        );
      return toEvent(
        id,
        response.headers.get("etag") ?? "",
        input,
        input.meetingRequestId ? "failure" : "none",
      );
    },
    async getEvent(id) {
      const { text, etag } = await fetchOne(id);
      return toEvent(id, etag, readIcs(text).event, "none");
    },
    async patchEvent(id, patch: CalendarEventPatch, ifMatch) {
      const current = await fetchOne(id);
      const parsed = readIcs(current.text);
      const merged: CalendarEventInput = {
        ...parsed.event,
        ...patch,
        title: patch.title ?? parsed.event.title,
        start: patch.start ?? parsed.event.start,
        end: patch.end ?? parsed.event.end,
        attendees: patch.attendees ?? parsed.event.attendees,
      };
      const response = await dav(account, doFetch, "PUT", resource(id), {
        body: buildIcs(id, merged, parsed.sequence + 1),
        headers: {
          "content-type": "text/calendar; charset=utf-8",
          "if-match": ifMatch || current.etag,
        },
      });
      if (response.status === 412)
        throw new CalendarProviderError(
          "version_conflict",
          "The event changed.",
        );
      if (response.status === 404)
        throw new CalendarProviderError("not_found", "Event not found.");
      if (response.status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "iCloud event couldn't be updated.",
        );
      return toEvent(id, response.headers.get("etag") ?? "", merged, "none");
    },
    async deleteEvent(id, ifMatch) {
      const response = await dav(account, doFetch, "DELETE", resource(id), {
        headers: ifMatch ? { "if-match": ifMatch } : {},
      });
      if (response.status === 404) return "notFound";
      if (response.status === 412)
        throw new CalendarProviderError(
          "version_conflict",
          "The event changed.",
        );
      if (response.status >= 300)
        throw new CalendarProviderError(
          "provider_error",
          "iCloud event couldn't be deleted.",
        );
      return "deleted";
    },
  };
}
