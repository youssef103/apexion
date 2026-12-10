/**
 * The RRULE subset the social planner supports. Kept dependency-free so the
 * API schema, the composer and the scheduler all accept exactly the same rules.
 */
export type RecurrenceDay = {
  /** ISO weekday: 1 (Monday) .. 7 (Sunday). */
  weekday: number;
  /** nth weekday of the month (1..5 or -1); only valid with MONTHLY. */
  ordinal: number | null;
};

export type RecurrenceUntil = {
  year: number;
  month: number;
  day: number;
  /** Null for a date-only UNTIL, which means the end of that day. */
  time: { hour: number; minute: number; second: number } | null;
  /** True when the value ended in Z (an absolute instant). */
  utc: boolean;
};

export type ParsedRecurrence = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY";
  interval: number;
  byDay: RecurrenceDay[];
  until: RecurrenceUntil | null;
  count: number | null;
};

export type RecurrenceParseResult =
  | { ok: true; rule: ParsedRecurrence }
  | { ok: false; error: string };

const DAYS: Record<string, number> = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };
const ALLOWED_KEYS = new Set(["FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST"]);
export const MAX_RECURRENCE_COUNT = 1000;
export const MAX_RECURRENCE_INTERVAL = 52;

export function parseRecurrence(raw: string): RecurrenceParseResult {
  const fail = (error: string): RecurrenceParseResult => ({ ok: false, error });
  const parts = new Map<string, string>();
  for (const piece of raw.trim().replace(/^RRULE:/i, "").split(";")) {
    if (!piece) continue;
    const eq = piece.indexOf("=");
    if (eq <= 0) return fail("Recurrence must be KEY=VALUE pairs.");
    const key = piece.slice(0, eq).toUpperCase();
    if (!ALLOWED_KEYS.has(key)) return fail(`${key} isn't supported. Use FREQ, INTERVAL, BYDAY, UNTIL or COUNT.`);
    if (parts.has(key)) return fail(`${key} is repeated.`);
    parts.set(key, piece.slice(eq + 1).toUpperCase());
  }
  const freq = parts.get("FREQ");
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY") {
    return fail("FREQ must be DAILY, WEEKLY or MONTHLY.");
  }
  let interval = 1;
  if (parts.has("INTERVAL")) {
    const value = parts.get("INTERVAL")!;
    if (!/^\d+$/.test(value)) return fail("INTERVAL must be a whole number.");
    interval = Number(value);
    if (interval < 1 || interval > MAX_RECURRENCE_INTERVAL) {
      return fail(`INTERVAL must be between 1 and ${MAX_RECURRENCE_INTERVAL}.`);
    }
  }
  const byDay: RecurrenceDay[] = [];
  if (parts.has("BYDAY")) {
    for (const token of parts.get("BYDAY")!.split(",")) {
      const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(token);
      if (!m) return fail(`BYDAY value "${token}" isn't valid.`);
      const ordinal = m[1] ? Number(m[1]) : null;
      if (ordinal !== null) {
        if (freq !== "MONTHLY") return fail("A numbered weekday (like 1MO) only works with FREQ=MONTHLY.");
        if (ordinal === 0 || ordinal > 5 || ordinal < -1) return fail("A numbered weekday must be 1 to 5 or -1.");
      }
      byDay.push({ weekday: DAYS[m[2]!]!, ordinal });
    }
    if (byDay.length === 0) return fail("BYDAY can't be empty.");
  }
  let until: RecurrenceUntil | null = null;
  if (parts.has("UNTIL")) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(parts.get("UNTIL")!);
    if (!m) return fail("UNTIL must look like 20261231 or 20261231T235959Z.");
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return fail("UNTIL isn't a real date.");
    const time = m[4] === undefined ? null : { hour: Number(m[4]), minute: Number(m[5]), second: Number(m[6]) };
    if (time && (time.hour > 23 || time.minute > 59 || time.second > 59)) return fail("UNTIL isn't a real time.");
    until = { year: y, month: mo, day: d, time, utc: m[7] === "Z" };
  }
  let count: number | null = null;
  if (parts.has("COUNT")) {
    const value = parts.get("COUNT")!;
    if (!/^\d+$/.test(value)) return fail("COUNT must be a whole number.");
    count = Number(value);
    if (count < 1 || count > MAX_RECURRENCE_COUNT) return fail(`COUNT must be between 1 and ${MAX_RECURRENCE_COUNT}.`);
    if (until) return fail("Use either COUNT or UNTIL, not both.");
  }
  return { ok: true, rule: { freq, interval, byDay, until, count } };
}
