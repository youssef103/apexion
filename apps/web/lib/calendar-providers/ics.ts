import { Temporal } from "temporal-polyfill";

/**
 * A small iCalendar reader for busy time: it understands what a calendar
 * link or a CalDAV calendar publishes (timed and all-day events, time zones,
 * the common recurrence rules, exceptions, cancellations and "free" events)
 * and nothing else. Anything it can't place is ignored, never guessed.
 */

export type IcsBusy = { start: string; end: string };

/** The feed uses something this reader can't place; busy time can't be trusted. */
export class IcsUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsUnsupportedError";
  }
}

type Rule = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count: number | null;
  until: Temporal.Instant | null;
  byDay: { ordinal: number | null; day: number }[];
  byMonthDay: number[];
  byMonth: number[];
};

type Moment = { zdt: Temporal.ZonedDateTime; allDay: boolean };

type Vevent = {
  uid: string;
  start: Moment;
  end: Moment | null;
  duration: Temporal.Duration | null;
  rule: Rule | null;
  exdates: Temporal.Instant[];
  recurrenceId: Temporal.Instant | null;
  cancelled: boolean;
  transparent: boolean;
};

const MAX_EVENTS = 5000;
const MAX_OCCURRENCES = 4000;

/** Windows time zone names Outlook writes, mapped to IANA. */
const WINDOWS_ZONES: Record<string, string> = {
  UTC: "UTC",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw",
  "E. Europe Standard Time": "Europe/Chisinau",
  "FLE Standard Time": "Europe/Kiev",
  "GTB Standard Time": "Europe/Bucharest",
  "Russian Standard Time": "Europe/Moscow",
  "Turkey Standard Time": "Europe/Istanbul",
  "Arabian Standard Time": "Asia/Dubai",
  "Arab Standard Time": "Asia/Riyadh",
  "Egypt Standard Time": "Africa/Cairo",
  "Israel Standard Time": "Asia/Jerusalem",
  "India Standard Time": "Asia/Kolkata",
  "China Standard Time": "Asia/Shanghai",
  "Tokyo Standard Time": "Asia/Tokyo",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "Pacific Standard Time": "America/Los_Angeles",
  "Mountain Standard Time": "America/Denver",
  "Central Standard Time": "America/Chicago",
  "Eastern Standard Time": "America/New_York",
  "Atlantic Standard Time": "America/Halifax",
};

function unfold(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

type Prop = { name: string; params: Record<string, string>; value: string };

function parseLine(line: string): Prop | null {
  // The first colon outside a quoted parameter separates name from value.
  let quoted = false;
  let split = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ":" && !quoted) {
      split = i;
      break;
    }
  }
  if (split < 1) return null;
  const head = line.slice(0, split);
  const value = line.slice(split + 1);
  const [name = "", ...rawParams] = head.split(";");
  const params: Record<string, string> = {};
  for (const raw of rawParams) {
    const eq = raw.indexOf("=");
    if (eq < 1) continue;
    params[raw.slice(0, eq).toUpperCase()] = raw
      .slice(eq + 1)
      .replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value };
}

function zoneFor(tzid: string | undefined, fallback: string): string {
  const candidates = [tzid, tzid ? WINDOWS_ZONES[tzid] : undefined];
  for (const zone of candidates) {
    if (!zone) continue;
    try {
      Temporal.Now.zonedDateTimeISO(zone);
      return zone;
    } catch {
      // Unknown zone name: try the next spelling.
    }
  }
  // A named zone we can't resolve would put events hours off: refuse.
  if (tzid) throw new IcsUnsupportedError(`Unknown time zone ${tzid}`);
  return fallback;
}

function parseMoment(prop: Prop, fallbackZone: string): Moment | null {
  const raw = prop.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  try {
    if (date) {
      const zone = zoneFor(prop.params["TZID"], fallbackZone);
      return {
        zdt: Temporal.PlainDate.from({
          year: Number(date[1]),
          month: Number(date[2]),
          day: Number(date[3]),
        }).toZonedDateTime({ timeZone: zone }),
        allDay: true,
      };
    }
    const time = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(raw);
    if (!time) return null;
    const fields = {
      year: Number(time[1]),
      month: Number(time[2]),
      day: Number(time[3]),
      hour: Number(time[4]),
      minute: Number(time[5]),
      second: Number(time[6]),
    };
    const zone = time[7] ? "UTC" : zoneFor(prop.params["TZID"], fallbackZone);
    return {
      zdt: Temporal.PlainDateTime.from(fields).toZonedDateTime(zone, {
        disambiguation: "compatible",
      }),
      allDay: false,
    };
  } catch (error) {
    if (error instanceof IcsUnsupportedError) throw error;
    return null;
  }
}

function parseDuration(value: string): Temporal.Duration | null {
  try {
    return Temporal.Duration.from(value.replace(/^\+/, ""));
  } catch {
    return null;
  }
}

const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

function parseRule(value: string, fallbackZone: string): Rule | null {
  const parts: Record<string, string> = {};
  for (const piece of value.split(";")) {
    const eq = piece.indexOf("=");
    if (eq > 0) parts[piece.slice(0, eq).toUpperCase()] = piece.slice(eq + 1);
  }
  const freq = parts["FREQ"];
  if (
    freq !== "DAILY" &&
    freq !== "WEEKLY" &&
    freq !== "MONTHLY" &&
    freq !== "YEARLY"
  ) {
    throw new IcsUnsupportedError(`Unsupported recurrence ${freq ?? ""}`);
  }
  let until: Temporal.Instant | null = null;
  if (parts["UNTIL"]) {
    const moment = parseMoment(
      { name: "UNTIL", params: {}, value: parts["UNTIL"] },
      fallbackZone,
    );
    if (!moment) throw new IcsUnsupportedError("Bad UNTIL");
    until = moment.allDay
      ? moment.zdt.add({ days: 1 }).toInstant()
      : moment.zdt.toInstant();
  }
  for (const key of [
    "BYSETPOS",
    "BYYEARDAY",
    "BYWEEKNO",
    "BYHOUR",
    "BYMINUTE",
  ]) {
    if (parts[key]) throw new IcsUnsupportedError(`Unsupported ${key}`);
  }
  const byDay = (parts["BYDAY"] ?? "").split(",").flatMap((token) => {
    const match = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(token);
    if (!match) return [];
    return [
      {
        ordinal: match[1] ? Number(match[1]) : null,
        day: WEEKDAYS.indexOf(match[2]!) + 1,
      },
    ];
  });
  const numbers = (key: string) =>
    (parts[key] ?? "")
      .split(",")
      .map(Number)
      .filter((n) => Number.isInteger(n) && n !== 0);
  return {
    freq,
    interval: Math.max(1, Number(parts["INTERVAL"] ?? 1) || 1),
    count: parts["COUNT"] ? Number(parts["COUNT"]) || null : null,
    until,
    byDay,
    byMonthDay: numbers("BYMONTHDAY"),
    byMonth: numbers("BYMONTH"),
  };
}

function parseVevents(text: string): Vevent[] {
  const lines = unfold(text);
  let feedZone = "UTC";
  for (const line of lines) {
    const prop = parseLine(line);
    if (prop?.name === "X-WR-TIMEZONE") feedZone = zoneFor(prop.value, "UTC");
  }
  const events: Vevent[] = [];
  let block: Prop[] | null = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      block = [];
      continue;
    }
    if (upper === "END:VEVENT") {
      if (block) {
        const event = buildEvent(block, feedZone);
        if (event) events.push(event);
        if (events.length >= MAX_EVENTS) {
          throw new IcsUnsupportedError("Too many events");
        }
      }
      block = null;
      continue;
    }
    if (!block) continue;
    const prop = parseLine(line);
    if (prop) block.push(prop);
  }
  return events;
}

function buildEvent(props: Prop[], feedZone: string): Vevent | null {
  const first = (name: string) => props.find((p) => p.name === name);
  const dtstart = first("DTSTART");
  if (!dtstart) return null;
  const start = parseMoment(dtstart, feedZone);
  if (!start) return null;
  const dtend = first("DTEND");
  const end = dtend ? parseMoment(dtend, feedZone) : null;
  const duration = first("DURATION")
    ? parseDuration(first("DURATION")!.value)
    : null;
  const rrule = first("RRULE");
  const recurrence = first("RECURRENCE-ID");
  const recurrenceMoment = recurrence
    ? parseMoment(recurrence, feedZone)
    : null;
  const exdates = props
    .filter((p) => p.name === "EXDATE")
    .flatMap((p) =>
      p.value.split(",").flatMap((value) => {
        const moment = parseMoment({ ...p, value }, feedZone);
        return moment ? [moment.zdt.toInstant()] : [];
      }),
    );
  return {
    uid: first("UID")?.value ?? "",
    start,
    end,
    duration,
    rule: rrule ? parseRule(rrule.value, feedZone) : null,
    exdates,
    recurrenceId: recurrenceMoment ? recurrenceMoment.zdt.toInstant() : null,
    cancelled: first("STATUS")?.value.toUpperCase() === "CANCELLED",
    transparent: first("TRANSP")?.value.toUpperCase() === "TRANSPARENT",
  };
}

function lengthOf(event: Vevent): Temporal.Duration {
  if (event.end) {
    const ms =
      event.end.zdt.epochMilliseconds - event.start.zdt.epochMilliseconds;
    return Temporal.Duration.from({ milliseconds: Math.max(0, ms) });
  }
  if (event.duration) return event.duration;
  return event.start.allDay
    ? Temporal.Duration.from({ days: 1 })
    : Temporal.Duration.from({ seconds: 0 });
}

function nthWeekdayOfMonth(
  year: number,
  month: number,
  weekday: number,
  ordinal: number,
): Temporal.PlainDate | null {
  const first = Temporal.PlainDate.from({ year, month, day: 1 });
  const length = first.daysInMonth;
  const days: number[] = [];
  for (let day = 1; day <= length; day++) {
    if (first.add({ days: day - 1 }).dayOfWeek === weekday) days.push(day);
  }
  const index = ordinal > 0 ? ordinal - 1 : days.length + ordinal;
  const day = days[index];
  return day ? Temporal.PlainDate.from({ year, month, day }) : null;
}

/** The dates one recurrence period produces, before times are applied. */
function periodDates(
  rule: Rule,
  anchor: Temporal.PlainDate,
  k: number,
): Temporal.PlainDate[] {
  const step = k * rule.interval;
  if (rule.freq === "DAILY") return [anchor.add({ days: step })];
  if (rule.freq === "WEEKLY") {
    const monday = anchor.subtract({ days: anchor.dayOfWeek - 1 });
    const week = monday.add({ weeks: step });
    const days = rule.byDay.length
      ? rule.byDay.map((entry) => entry.day)
      : [anchor.dayOfWeek];
    return days.sort((a, b) => a - b).map((day) => week.add({ days: day - 1 }));
  }
  const monthBase =
    rule.freq === "MONTHLY"
      ? anchor.toPlainYearMonth().add({ months: step })
      : anchor.toPlainYearMonth().add({ years: step });
  const months =
    rule.freq === "YEARLY"
      ? rule.byMonth.length
        ? rule.byMonth
        : [anchor.month]
      : [monthBase.month];
  const out: Temporal.PlainDate[] = [];
  for (const month of months) {
    const year = monthBase.year;
    if (rule.byDay.length) {
      for (const entry of rule.byDay) {
        if (entry.ordinal !== null) {
          const date = nthWeekdayOfMonth(year, month, entry.day, entry.ordinal);
          if (date) out.push(date);
        } else {
          const length = Temporal.PlainDate.from({
            year,
            month,
            day: 1,
          }).daysInMonth;
          for (let day = 1; day <= length; day++) {
            const date = Temporal.PlainDate.from({ year, month, day });
            if (date.dayOfWeek === entry.day) out.push(date);
          }
        }
      }
    } else {
      const monthDays = rule.byMonthDay.length ? rule.byMonthDay : [anchor.day];
      const length = Temporal.PlainDate.from({
        year,
        month,
        day: 1,
      }).daysInMonth;
      for (const raw of monthDays) {
        const day = raw > 0 ? raw : length + raw + 1;
        if (day >= 1 && day <= length) {
          out.push(Temporal.PlainDate.from({ year, month, day }));
        }
      }
    }
  }
  return out.sort(Temporal.PlainDate.compare);
}

/** First recurrence period worth expanding, so old series needn't be walked from the start. */
function firstPeriod(
  rule: Rule,
  anchor: Temporal.PlainDate,
  windowStart: Temporal.Instant,
  zone: string,
): number {
  if (rule.count !== null) return 0;
  const from = windowStart.toZonedDateTimeISO(zone).toPlainDate();
  if (Temporal.PlainDate.compare(from, anchor) <= 0) return 0;
  const unit =
    rule.freq === "DAILY"
      ? "days"
      : rule.freq === "WEEKLY"
        ? "weeks"
        : rule.freq === "MONTHLY"
          ? "months"
          : "years";
  const gap = anchor.until(from, { largestUnit: unit })[unit];
  // One period of slack covers weekday/month-day expansion around the edge.
  return Math.max(0, Math.floor(gap / rule.interval) - 1);
}

function occurrences(
  event: Vevent,
  windowStart: Temporal.Instant,
  windowEnd: Temporal.Instant,
): Temporal.ZonedDateTime[] {
  if (!event.rule) return [event.start.zdt];
  const rule = event.rule;
  const zone = event.start.zdt.timeZoneId;
  const anchor = event.start.zdt.toPlainDate();
  const time = event.start.zdt.toPlainTime();
  const out: Temporal.ZonedDateTime[] = [];
  let produced = 0;
  const first = firstPeriod(rule, anchor, windowStart, zone);
  for (let k = first; k < first + MAX_OCCURRENCES; k++) {
    const dates = periodDates(rule, anchor, k);
    let passedWindow = false;
    for (const date of dates) {
      const instance = date.toZonedDateTime({
        timeZone: zone,
        plainTime: time,
      });
      if (
        Temporal.Instant.compare(
          instance.toInstant(),
          event.start.zdt.toInstant(),
        ) < 0
      ) {
        continue;
      }
      if (
        rule.until &&
        Temporal.Instant.compare(instance.toInstant(), rule.until) > 0
      ) {
        return out;
      }
      produced++;
      if (rule.count !== null && produced > rule.count) return out;
      if (Temporal.Instant.compare(instance.toInstant(), windowEnd) >= 0) {
        passedWindow = true;
        continue;
      }
      out.push(instance);
    }
    if (passedWindow) return out;
    if (dates.length === 0 && k > 400) return out;
  }
  throw new IcsUnsupportedError("Recurrence too long to expand");
}

/**
 * Busy intervals inside `[from, to)` for a calendar feed. Events marked free,
 * cancelled events and instances a feed replaced with an exception don't
 * count as busy.
 */
export function icsBusyIntervals(
  text: string,
  from: string,
  to: string,
): IcsBusy[] {
  const windowStart = Temporal.Instant.from(from);
  const windowEnd = Temporal.Instant.from(to);
  const events = parseVevents(text);
  const replaced = new Set(
    events
      .filter((event) => event.recurrenceId)
      .map((event) => `${event.uid}|${event.recurrenceId!.epochMilliseconds}`),
  );
  const busy: IcsBusy[] = [];
  for (const event of events) {
    if (event.cancelled || event.transparent) continue;
    const length = lengthOf(event);
    const excluded = new Set(event.exdates.map((i) => i.epochMilliseconds));
    for (const start of occurrences(event, windowStart, windowEnd)) {
      const startInstant = start.toInstant();
      const key = startInstant.epochMilliseconds;
      if (excluded.has(key)) continue;
      if (!event.recurrenceId && replaced.has(`${event.uid}|${key}`)) continue;
      const endInstant = start.add(length).toInstant();
      if (Temporal.Instant.compare(endInstant, windowStart) <= 0) continue;
      if (Temporal.Instant.compare(startInstant, windowEnd) >= 0) continue;
      busy.push({ start: startInstant.toString(), end: endInstant.toString() });
    }
  }
  return busy;
}

/** True when the text looks like an iCalendar feed with at least a calendar. */
export function looksLikeIcs(text: string): boolean {
  return /^\s*BEGIN:VCALENDAR/i.test(text);
}

/** Free-form name from the feed, when it publishes one. */
export function icsCalendarName(text: string): string | null {
  for (const line of unfold(text)) {
    const prop = parseLine(line);
    if (prop && (prop.name === "X-WR-CALNAME" || prop.name === "NAME")) {
      const name = prop.value.trim();
      if (name) return name;
    }
  }
  return null;
}
