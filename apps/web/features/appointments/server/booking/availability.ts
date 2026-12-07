import type { WeeklySchedule } from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";

/**
 * Bookable slots are derived purely from the shared weekly schedule, the
 * appointment duration, and the workspace's booking window and notice —
 * callers pass whatever is busy (Google free/busy plus existing bookings)
 * and get the remaining five-minute-aligned starts back. All slot instants
 * are computed in the schedule's IANA time zone and returned as ISO
 * instants; a local time that is nonexistent or ambiguous because of DST is
 * never offered (`disambiguation: "reject"`).
 */
export type BusyIntervalInput = { start: string; end: string };

export type AvailabilitySettings = {
  /** The validated weekly schedule, or `null` while it isn't configured. */
  schedule: WeeklySchedule | null;
  horizonDays: number;
  minNoticeMinutes: number;
};

export type AvailabilityWindow = {
  schedule: WeeklySchedule;
  durationMinutes: number;
  horizonDays: number;
  minNoticeMinutes: number;
  now: Temporal.Instant;
  /** First local day to offer slots for; `null` means today. */
  startDay: string | null;
  busy: readonly BusyIntervalInput[];
};

export type AvailabilityResult = {
  timezone: string;
  /** Ascending five-minute-aligned ISO instants. */
  slots: string[];
};

/** The calendar day (`YYYY-MM-DD`) the instant falls on in the time zone. */
export function localDayOf(
  instant: Temporal.Instant,
  timezone: string,
): string {
  return instant.toZonedDateTimeISO(timezone).toPlainDate().toString();
}

/** The start of a local day, as an instant in that time zone. */
function dayStart(day: string, timezone: string): Temporal.Instant {
  return Temporal.PlainDate.from(day)
    .toZonedDateTime({ timeZone: timezone })
    .toInstant();
}

function hoursMinutesToMinutes(value: string): number {
  const [hours, minutes] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

/** Rounds wall-clock minutes up to the next five-minute mark. */
function alignedUp(minutes: number): number {
  const remainder = minutes % 5;
  return remainder === 0 ? minutes : minutes + (5 - remainder);
}

type PreparedBusy = { start: Temporal.Instant; end: Temporal.Instant };

type SlotContext = {
  timezone: string;
  durationMinutes: number;
  earliest: Temporal.Instant;
  busy: readonly PreparedBusy[];
};

function busyOverlapsSlot(
  busy: readonly PreparedBusy[],
  slotStart: Temporal.Instant,
  slotEnd: Temporal.Instant,
): boolean {
  return busy.some(
    (interval) =>
      Temporal.Instant.compare(interval.start, slotEnd) < 0 &&
      Temporal.Instant.compare(interval.end, slotStart) > 0,
  );
}

/** The instant a local start names, or `null` when it is not bookable. */
function bookableSlotStart(
  day: Temporal.PlainDate,
  startMinutes: number,
  closeMinutes: number,
  context: SlotContext,
): Temporal.Instant | null {
  const slotStartLocal = day.toPlainDateTime({
    hour: Math.floor(startMinutes / 60),
    minute: startMinutes % 60,
  });
  let slotStart: Temporal.Instant;
  try {
    slotStart = slotStartLocal
      .toZonedDateTime(context.timezone, { disambiguation: "reject" })
      .toInstant();
  } catch {
    // A nonexistent (gap) or ambiguous (fold) local time is never
    // offered; there is no instant a booking could name for it.
    return null;
  }
  const slotEnd = slotStart.add({ minutes: context.durationMinutes });
  // The appointment must also end inside the interval's local hours:
  // across a DST gap the elapsed end lands later on the wall clock
  // than the arithmetic above, so validate the zoned end too.
  const zonedEnd = slotEnd
    .toZonedDateTimeISO(context.timezone)
    .toPlainDateTime();
  const closeLocal = day.toPlainDateTime({
    hour: Math.floor(closeMinutes / 60),
    minute: closeMinutes % 60,
  });
  if (Temporal.PlainDateTime.compare(zonedEnd, closeLocal) > 0) return null;
  if (
    Temporal.Instant.compare(slotStart, context.earliest) < 0 ||
    busyOverlapsSlot(context.busy, slotStart, slotEnd)
  ) {
    return null;
  }
  return slotStart;
}

function slotsForInterval(
  day: Temporal.PlainDate,
  interval: WeeklySchedule["intervals"][number],
  context: SlotContext,
): string[] {
  const closeMinutes = hoursMinutesToMinutes(interval.close);
  const slots: string[] = [];
  let startMinutes = alignedUp(hoursMinutesToMinutes(interval.open));
  while (startMinutes + context.durationMinutes <= closeMinutes) {
    const slotStart = bookableSlotStart(
      day,
      startMinutes,
      closeMinutes,
      context,
    );
    if (slotStart) slots.push(slotStart.toString());
    startMinutes += context.durationMinutes;
  }
  return slots;
}

function slotsForDay(
  day: Temporal.PlainDate,
  schedule: WeeklySchedule,
  context: SlotContext,
): string[] {
  // The schedule numbers days 0 (Sunday) to 6 (Saturday); Temporal numbers
  // Monday 1 to Sunday 7.
  const weekday = day.dayOfWeek % 7;
  const slots: string[] = [];
  for (const interval of schedule.intervals) {
    if (interval.day !== weekday) continue;
    slots.push(...slotsForInterval(day, interval, context));
  }
  return slots;
}

export function computeAvailability(
  window: AvailabilityWindow,
): AvailabilityResult {
  const timezone = window.schedule.timezone;
  const today = localDayOf(window.now, timezone);
  const firstDay =
    window.startDay && window.startDay > today ? window.startDay : today;
  // The horizon is inclusive of today: the last bookable day is today plus
  // `horizonDays - 1`; slots must start before today plus `horizonDays`.
  const horizonLimit = dayStart(
    Temporal.PlainDate.from(today).add({ days: window.horizonDays }).toString(),
    timezone,
  );
  const lastDay = Temporal.PlainDate.from(today)
    .add({ days: window.horizonDays - 1 })
    .toString();
  const context: SlotContext = {
    timezone,
    durationMinutes: window.durationMinutes,
    earliest: window.now.add({ minutes: window.minNoticeMinutes }),
    busy: window.busy.map((interval) => ({
      start: Temporal.Instant.from(interval.start),
      end: Temporal.Instant.from(interval.end),
    })),
  };
  const slots: string[] = [];
  for (
    let day = Temporal.PlainDate.from(firstDay);
    Temporal.PlainDate.compare(day, lastDay) <= 0;
    day = day.add({ days: 1 })
  ) {
    if (
      Temporal.Instant.compare(
        dayStart(day.toString(), timezone),
        horizonLimit,
      ) >= 0
    ) {
      break;
    }
    slots.push(...slotsForDay(day, window.schedule, context));
  }
  // Overlapping schedule intervals (an owner's 09:00–17:00 plus 10:00–12:00)
  // would emit the same slot twice; the contract requires strictly ascending
  // starts, so duplicates are collapsed after the sort.
  slots.sort(Temporal.Instant.compare);
  return {
    timezone,
    slots: slots.filter(
      (slot, index) => index === 0 || slot !== slots[index - 1]!,
    ),
  };
}

/**
 * Whether a concrete slot start may still be booked under the schedule,
 * duration, window, and notice. Uses no busy information: callers check the
 * calendar and existing bookings separately, right before reserving.
 */
export function isSlotOffered(
  input: {
    settings: AvailabilitySettings;
    durationMinutes: number;
    now: Temporal.Instant;
    slotStart: string;
  },
  startDay?: string,
): boolean {
  const slotStart = Temporal.Instant.from(input.slotStart);
  if (!input.settings.schedule) return false;
  const timezone = input.settings.schedule.timezone;
  const result = computeAvailability({
    schedule: input.settings.schedule,
    durationMinutes: input.durationMinutes,
    horizonDays: input.settings.horizonDays,
    minNoticeMinutes: input.settings.minNoticeMinutes,
    now: input.now,
    startDay: startDay ?? localDayOf(slotStart, timezone),
    busy: [],
  });
  return result.slots.some(
    (slot) =>
      Temporal.Instant.compare(Temporal.Instant.from(slot), slotStart) === 0,
  );
}

// ---------------------------------------------------------------------------
// Orchestration over injected stores

export type AvailabilityStores = {
  now: () => Temporal.Instant;
  settings: () => Promise<AvailabilitySettings | null>;
  /** `null` when the type doesn't exist. */
  type: (typeId: string) => Promise<{ durationMinutes: number } | null>;
  /**
   * Busy intervals from Google Calendar over the requested window. Any
   * thrown error means the calendar's availability is unknown.
   */
  busy: (
    from: Temporal.Instant,
    to: Temporal.Instant,
  ) => Promise<readonly BusyIntervalInput[]>;
  /**
   * Busy intervals from the app's own pending/confirmed bookings over the
   * same window; merged into the busy set when present. An error here is a
   * server fault and propagates instead of masquerading as availability.
   */
  localBusy?: (
    from: Temporal.Instant,
    to: Temporal.Instant,
  ) => Promise<readonly BusyIntervalInput[]>;
};

export type BookingAvailabilityResult = {
  typeId: string;
  timezone: string;
  slots: string[];
};

/**
 * Availability for a type, or `null` when the type doesn't exist. A free/busy
 * error fails closed: no slots are offered rather than a busy calendar
 * appearing free.
 */
export async function bookingAvailability(
  stores: AvailabilityStores,
  typeId: string,
  startDay: string | null,
): Promise<BookingAvailabilityResult | null> {
  const type = await stores.type(typeId);
  if (!type) return null;
  const settings = await stores.settings();
  const effective: AvailabilitySettings = settings ?? {
    schedule: null,
    horizonDays: 30,
    minNoticeMinutes: 24 * 60,
  };
  const now = stores.now();
  const timezone = effective.schedule?.timezone ?? "UTC";
  if (!effective.schedule) {
    return { typeId, timezone: "UTC", slots: [] };
  }
  const firstDay =
    startDay && startDay > localDayOf(now, timezone)
      ? startDay
      : localDayOf(now, timezone);
  const from = dayStart(firstDay, timezone);
  const to = dayStart(todayPlus(effective, now, timezone), timezone);
  let busy: readonly BusyIntervalInput[] = [];
  try {
    busy = await stores.busy(from, to);
  } catch {
    return { typeId, timezone, slots: [] };
  }
  if (stores.localBusy) {
    const local = await stores.localBusy(from, to);
    busy = [...busy, ...local];
  }
  const result = computeAvailability({
    schedule: effective.schedule,
    durationMinutes: type.durationMinutes,
    horizonDays: effective.horizonDays,
    minNoticeMinutes: effective.minNoticeMinutes,
    now,
    startDay,
    busy,
  });
  return { typeId, timezone: result.timezone, slots: result.slots };
}

/** The day after the last bookable one: today plus the horizon. */
function todayPlus(
  settings: AvailabilitySettings,
  now: Temporal.Instant,
  timezone: string,
): string {
  return Temporal.PlainDate.from(localDayOf(now, timezone))
    .add({ days: settings.horizonDays })
    .toString();
}
