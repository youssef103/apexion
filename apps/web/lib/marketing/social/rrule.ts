import { parseRecurrence, type ParsedRecurrence } from "@systemcraft/shared/social-recurrence";
import { Temporal } from "temporal-polyfill";

export type RecurrenceOptions = {
  /** The first occurrence; every later one is computed from it, so nothing drifts. */
  anchor: Temporal.Instant;
  /** The next occurrence must be strictly after this instant. */
  after: Temporal.Instant;
  timeZone: string;
};

/** Bounds the search so a malformed or exhausted rule can't spin. */
const MAX_PERIODS = 4000;

function lastDayOfMonth(year: number, month: number): number {
  return Temporal.PlainDate.from({ year, month, day: 1 }).daysInMonth;
}

function weekdayDates(year: number, month: number, weekday: number, ordinal: number | null): Temporal.PlainDate[] {
  const days = lastDayOfMonth(year, month);
  const matches: Temporal.PlainDate[] = [];
  for (let day = 1; day <= days; day++) {
    const date = Temporal.PlainDate.from({ year, month, day });
    if (date.dayOfWeek === weekday) matches.push(date);
  }
  if (ordinal === null) return matches;
  const pick = ordinal > 0 ? matches[ordinal - 1] : matches[matches.length + ordinal];
  return pick ? [pick] : [];
}

/** Dates of the `period`-th repetition, ascending, never before the anchor date. */
function periodDates(rule: ParsedRecurrence, anchor: Temporal.PlainDate, period: number): Temporal.PlainDate[] {
  const dates: Temporal.PlainDate[] = [];
  if (rule.freq === "DAILY") {
    const date = anchor.add({ days: period * rule.interval });
    if (rule.byDay.length === 0 || rule.byDay.some((d) => d.weekday === date.dayOfWeek)) dates.push(date);
  } else if (rule.freq === "WEEKLY") {
    const weekStart = anchor.subtract({ days: anchor.dayOfWeek - 1 }).add({ weeks: period * rule.interval });
    const weekdays = rule.byDay.length ? rule.byDay.map((d) => d.weekday) : [anchor.dayOfWeek];
    for (const weekday of [...new Set(weekdays)].sort((a, b) => a - b)) {
      dates.push(weekStart.add({ days: weekday - 1 }));
    }
  } else {
    const month = anchor.with({ day: 1 }).add({ months: period * rule.interval });
    if (rule.byDay.length) {
      for (const spec of rule.byDay) {
        dates.push(...weekdayDates(month.year, month.month, spec.weekday, spec.ordinal));
      }
    } else {
      // "The 31st" lands on the last day of shorter months instead of skipping them.
      dates.push(month.with({ day: Math.min(anchor.day, month.daysInMonth) }));
    }
    dates.sort(Temporal.PlainDate.compare);
  }
  return dates.filter((d) => Temporal.PlainDate.compare(d, anchor) >= 0);
}

function pastUntil(rule: ParsedRecurrence, at: Temporal.ZonedDateTime, timeZone: string): boolean {
  const until = rule.until;
  if (!until) return false;
  if (until.utc && until.time) {
    const limit = Temporal.Instant.from(
      `${String(until.year).padStart(4, "0")}-${String(until.month).padStart(2, "0")}-${String(until.day).padStart(2, "0")}T${String(until.time.hour).padStart(2, "0")}:${String(until.time.minute).padStart(2, "0")}:${String(until.time.second).padStart(2, "0")}Z`,
    );
    return Temporal.Instant.compare(at.toInstant(), limit) > 0;
  }
  // No Z: the limit is wall-clock time in the series timezone (date-only means end of day).
  void timeZone;
  const limit = Temporal.PlainDateTime.from({
    year: until.year,
    month: until.month,
    day: until.day,
    hour: until.time?.hour ?? 23,
    minute: until.time?.minute ?? 59,
    second: until.time?.second ?? 59,
  });
  return Temporal.PlainDateTime.compare(at.toPlainDateTime(), limit) > 0;
}

/**
 * Next occurrence strictly after `after`, or null when the rule is invalid or
 * has ended. Occurrences are always derived from the anchor's wall-clock time
 * in `timeZone`, so a 09:00 post stays at 09:00 across DST and a "31st"
 * post returns to the 31st after a short month.
 */
export function nextOccurrence(raw: string, options: RecurrenceOptions): Temporal.Instant | null {
  const parsed = parseRecurrence(raw);
  if (!parsed.ok) return null;
  const rule = parsed.rule;
  const { timeZone } = options;
  const anchorZoned = options.anchor.toZonedDateTimeISO(timeZone);
  const anchorDate = anchorZoned.toPlainDate();
  const time = anchorZoned.toPlainTime();
  let produced = 0;
  for (let period = 0; period < MAX_PERIODS; period++) {
    for (const date of periodDates(rule, anchorDate, period)) {
      const at = date.toZonedDateTime({ timeZone, plainTime: time });
      if (pastUntil(rule, at, timeZone)) return null;
      produced++;
      if (rule.count !== null && produced > rule.count) return null;
      if (Temporal.Instant.compare(at.toInstant(), options.after) > 0) return at.toInstant();
    }
  }
  return null;
}
