import type { SiteDocument } from "@systemcraft/shared";

export type WebinarDocument = Extract<SiteDocument, { kind: "webinars" }>;

export type WebinarIssue =
  | "nameMissing"
  | "startsAtMissing"
  | "startsAtPast"
  | "liveLinkMissing"
  | "liveLinkInvalid"
  | "timezoneInvalid"
  | "registrationFormMissing";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isValidTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const FALLBACK_ZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Stockholm",
  "Africa/Cairo",
  "Asia/Riyadh",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function listTimezones(): string[] {
  const intl = Intl as typeof Intl & {
    supportedValuesOf?: (key: "timeZone") => string[];
  };
  try {
    const zones = intl.supportedValuesOf?.("timeZone");
    if (zones && zones.length > 0) {
      return zones.includes("UTC") ? zones : ["UTC", ...zones];
    }
  } catch {
    // Older engines: use the short list.
  }
  return FALLBACK_ZONES;
}

/** Milliseconds a zone is ahead of UTC at the given instant. */
function zoneOffsetMs(utcMs: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instant of a `datetime-local` wall-clock value in the webinar's timezone; null if unparsable. */
export function webinarStartMs(startsAt: string | null, timezone: string): number | null {
  if (!startsAt) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(startsAt);
  if (!match || !isValidTimezone(timezone)) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let utc = wall - zoneOffsetMs(wall, timezone);
  // One refinement handles offsets that differ across a DST boundary.
  utc = wall - zoneOffsetMs(utc, timezone);
  return utc;
}

export function webinarIssues(document: WebinarDocument, now: number): WebinarIssue[] {
  const issues: WebinarIssue[] = [];
  if (!document.name.trim()) issues.push("nameMissing");
  if (!isValidTimezone(document.timezone)) issues.push("timezoneInvalid");
  if (document.mode === "live") {
    const start = webinarStartMs(document.startsAt, document.timezone);
    if (!document.startsAt) issues.push("startsAtMissing");
    else if (start !== null && start < now) issues.push("startsAtPast");
    if (!document.liveLink.trim()) issues.push("liveLinkMissing");
    else if (!isHttpUrl(document.liveLink)) issues.push("liveLinkInvalid");
  }
  if (!document.registrationFormId) issues.push("registrationFormMissing");
  return issues;
}
