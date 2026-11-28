import { createHash, createHmac } from "node:crypto";
import { Temporal } from "temporal-polyfill";
import { SELF_SERVICE_TOKEN_AUDIENCE } from "@systemcraft/shared";

const ALGORITHM = "HS256";

type Interval = { day: number; open: string; close: string };
type Schedule = { timezone: string; intervals: Interval[] };

function signingKey(): Uint8Array {
  const value = process.env["VISITOR_TOKEN_SECRET"];
  if (!value) throw new Error("VISITOR_TOKEN_SECRET is not set.");
  const key = new Uint8Array(Buffer.from(value, "base64"));
  if (key.byteLength < 32) {
    throw new Error("VISITOR_TOKEN_SECRET must be at least 32 bytes.");
  }
  return key;
}

function base64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

/**
 * An HS256 JWT with the same claims and audience as the web app's booking
 * tokens, so the existing verifier and hash-only storage accept it. The raw
 * token is returned once; only its hash is ever persisted.
 */
export function createBookingSelfServiceToken(input: {
  appointmentId: string;
  workspaceId: string;
  issuedAt: string;
}): string {
  const issuedAt = Math.floor(
    Temporal.Instant.from(input.issuedAt).epochMilliseconds / 1000,
  );
  const header = base64url(JSON.stringify({ alg: ALGORITHM, typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      sub: input.appointmentId,
      wid: input.workspaceId,
      iat: issuedAt,
      aud: SELF_SERVICE_TOKEN_AUDIENCE,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", signingKey())
    .update(unsigned)
    .digest("base64url");
  return `${unsigned}.${signature}`;
}

export function hashBookingSelfServiceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Absolute, validated manage URL; a missing origin fails before any write. */
export function bookingManageUrl(token: string): string {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin)
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not set; the booking link can't be built.",
    );
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be an absolute origin.");
  }
  const loopback =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.protocol !== "https:" &&
    !(loopback && process.env["NODE_ENV"] !== "production")
  ) {
    throw new Error("NEXT_PUBLIC_APP_URL must be an https origin.");
  }
  if (!token) throw new Error("The booking link needs its self-service code.");
  return new URL(`/booking?token=${encodeURIComponent(token)}`, url).toString();
}

/** Validates the stored schedule without trusting its JSON shape. */
export function workflowSchedule(raw: unknown): Schedule | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { timezone?: unknown; intervals?: unknown };
  if (typeof value.timezone !== "string" || !Array.isArray(value.intervals))
    return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value.timezone });
  } catch {
    return null;
  }
  const intervals: Interval[] = [];
  for (const item of value.intervals) {
    if (!item || typeof item !== "object") continue;
    const interval = item as Partial<Interval>;
    if (
      typeof interval.day !== "number" ||
      !Number.isInteger(interval.day) ||
      interval.day < 0 ||
      interval.day > 6 ||
      typeof interval.open !== "string" ||
      typeof interval.close !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.open) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.close)
    ) {
      continue;
    }
    intervals.push({
      day: interval.day,
      open: interval.open,
      close: interval.close,
    });
  }
  return { timezone: value.timezone, intervals };
}

function minutesOf(clock: string): number {
  const [hours, minutes] = clock.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function instantOf(
  day: Temporal.PlainDate,
  minutes: number,
  timezone: string,
): Temporal.Instant | null {
  const hour = Math.floor(minutes / 60);
  if (hour > 23) return null;
  try {
    return day
      .toPlainDateTime({ hour, minute: minutes % 60 })
      .toZonedDateTime(timezone, { disambiguation: "reject" })
      .toInstant();
  } catch {
    // A nonexistent or ambiguous local time (DST) is never offered.
    return null;
  }
}

function overlaps(
  start: Temporal.Instant,
  end: Temporal.Instant,
  busy: readonly { start: Temporal.Instant; end: Temporal.Instant }[],
): boolean {
  return busy.some((slot) => slot.start < end && start < slot.end);
}

/**
 * First bookable start after the minimum notice, inside the schedule and
 * free of the supplied busy intervals. `null` means no slot in the window.
 */
export function nextAvailableStart(input: {
  schedule: Schedule;
  durationMinutes: number;
  horizonDays: number;
  minNoticeMinutes: number;
  now: Temporal.Instant;
  busy: readonly { start: Temporal.Instant; end: Temporal.Instant }[];
}): Temporal.Instant | null {
  const { schedule, durationMinutes } = input;
  if (schedule.intervals.length === 0 || durationMinutes <= 0) return null;
  const earliest = input.now.add({
    seconds: Math.max(0, input.minNoticeMinutes) * 60,
  });
  const firstDay = earliest.toZonedDateTimeISO(schedule.timezone).toPlainDate();
  const horizon = Math.max(1, Math.min(90, input.horizonDays));

  for (let offset = 0; offset < horizon; offset += 1) {
    const day = firstDay.add({ days: offset });
    // Temporal: 1=Monday..7=Sunday; the stored schedule uses 0=Sunday..6=Saturday.
    const weekday = day.dayOfWeek % 7;
    for (const interval of schedule.intervals.filter(
      (item) => item.day === weekday,
    )) {
      const close = minutesOf(interval.close);
      let startMinute = Math.ceil(minutesOf(interval.open) / 5) * 5;
      while (startMinute + durationMinutes <= close) {
        const start = instantOf(day, startMinute, schedule.timezone);
        if (start) {
          const end = start.add({ seconds: durationMinutes * 60 });
          if (
            Temporal.Instant.compare(start, earliest) >= 0 &&
            !overlaps(start, end, input.busy)
          ) {
            return start;
          }
        }
        startMinute += 5;
      }
    }
  }
  return null;
}

/** An explicit local date/time, rejected when DST makes it invalid. */
export function explicitStart(input: {
  date: string;
  time: string;
  timezone: string;
}): Temporal.Instant | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)
  ) {
    return null;
  }
  try {
    const date = Temporal.PlainDate.from(input.date);
    const [hour, minute] = input.time.split(":").map(Number);
    return date
      .toPlainDateTime({ hour, minute })
      .toZonedDateTime(input.timezone, { disambiguation: "reject" })
      .toInstant();
  } catch {
    return null;
  }
}
