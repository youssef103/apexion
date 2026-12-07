/** Date and time formatting for the appointments page. */

/** "Mon, Nov 16" in the given IANA time zone. */
function formatDay(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: timezone,
  }).format(new Date(instant));
}

/** "14:00" in the given IANA time zone. */
export function formatClock(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).format(new Date(instant));
}

/** "Mon, Nov 16 · 14:00 – 14:30" in the schedule's time zone. */
export function formatSlot(
  start: string,
  end: string,
  timezone: string,
): string {
  return `${formatDay(start, timezone)} · ${formatClock(start, timezone)} – ${formatClock(end, timezone)}`;
}

/** "Nov 3, 2026" in the viewer's own time zone, for connected dates. */
export function formatCalendarDate(instant: string): string {
  const date = new Date(instant);
  return Number.isNaN(date.getTime())
    ? instant
    : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

/** The browser's IANA time zone, "UTC" when it can't be resolved. */
export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** All IANA time zones the runtime knows, cached across calls. */
let zoneCache: string[] | null = null;
export function allTimezones(): string[] {
  zoneCache ??=
    typeof Intl.supportedValuesOf === "function"
      ? [...Intl.supportedValuesOf("timeZone")]
      : ["UTC"];
  return zoneCache;
}

export function includeZone(zones: string[], zone: string): string[] {
  return zones.includes(zone) ? zones : [...zones, zone];
}

/** A never-changing subscription for client-only values. */
export const noopSubscribe = () => () => {};
/** The server snapshot for client-only values: nothing yet. */
export const noZones: string[] = [];
