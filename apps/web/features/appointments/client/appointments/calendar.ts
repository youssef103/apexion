import { Temporal } from "temporal-polyfill";
import type { WeeklySchedule } from "@systemcraft/shared";

export type CalendarView = "day" | "week" | "month";

function weekStart(date: Temporal.PlainDate): Temporal.PlainDate {
  return date.subtract({ days: date.dayOfWeek % 7 });
}

export function dateKeyAtInstant(instant: string, timeZone: string): string {
  return Temporal.Instant.from(instant)
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();
}

export function firstOpeningMinute(
  date: string,
  timeZone: string,
  schedule: WeeklySchedule,
): number | null {
  const day = Temporal.PlainDate.from(date);
  const start = day.toZonedDateTime(timeZone);
  const end = day.add({ days: 1 }).toZonedDateTime(timeZone);
  const firstScheduleDay = start.withTimeZone(schedule.timezone).toPlainDate();
  const lastScheduleDay = end
    .subtract({ nanoseconds: 1 })
    .withTimeZone(schedule.timezone)
    .toPlainDate();
  let first: number | null = null;

  for (
    let scheduleDay = firstScheduleDay;
    Temporal.PlainDate.compare(scheduleDay, lastScheduleDay) <= 0;
    scheduleDay = scheduleDay.add({ days: 1 })
  ) {
    for (const interval of schedule.intervals) {
      if (interval.day !== scheduleDay.dayOfWeek % 7) continue;
      const open = scheduleDay.toZonedDateTime({
        timeZone: schedule.timezone,
        plainTime: interval.open,
      });
      const close = scheduleDay.toZonedDateTime({
        timeZone: schedule.timezone,
        plainTime: interval.close,
      });
      if (
        Temporal.ZonedDateTime.compare(open, end) >= 0 ||
        Temporal.ZonedDateTime.compare(close, start) <= 0 ||
        Temporal.ZonedDateTime.compare(open, close) >= 0
      )
        continue;
      if (Temporal.ZonedDateTime.compare(open, start) <= 0) return 0;
      const localOpen = open.withTimeZone(timeZone);
      const minute = localOpen.hour * 60 + localOpen.minute;
      first = first === null ? minute : Math.min(first, minute);
    }
  }
  return first;
}

export function calendarDates(
  view: CalendarView,
  anchorDate: string,
): string[] {
  const anchor = Temporal.PlainDate.from(anchorDate);
  if (view === "day") return [anchor.toString()];

  if (view === "week") {
    const start = weekStart(anchor);
    return Array.from({ length: 7 }, (_, index) =>
      start.add({ days: index }).toString(),
    );
  }

  const monthStart = anchor.with({ day: 1 });
  const start = weekStart(monthStart);
  const days =
    Math.ceil(((monthStart.dayOfWeek % 7) + anchor.daysInMonth) / 7) * 7;
  return Array.from({ length: days }, (_, index) =>
    start.add({ days: index }).toString(),
  );
}

export function moveCalendarAnchor(
  view: CalendarView,
  anchorDate: string,
  amount: number,
  preferredMonthDay?: number,
): string {
  const anchor = Temporal.PlainDate.from(anchorDate);
  switch (view) {
    case "day":
      return anchor.add({ days: amount }).toString();
    case "week":
      return anchor.add({ days: amount * 7 }).toString();
    case "month": {
      const targetMonth = anchor.with({ day: 1 }).add({ months: amount });
      const day = Math.min(
        Math.max(preferredMonthDay ?? anchor.day, 1),
        targetMonth.daysInMonth,
      );
      return targetMonth.with({ day }).toString();
    }
  }
}

export function calendarPeriodLabel(
  view: CalendarView,
  anchorDate: string,
): string {
  const anchor = Temporal.PlainDate.from(anchorDate);
  switch (view) {
    case "day":
      return anchor.toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    case "week": {
      const start = weekStart(anchor);
      const end = start.add({ days: 6 });
      const startLabel = start.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
      });
      if (start.month === end.month && start.year === end.year) {
        return `${startLabel}–${end.day}, ${end.year}`;
      }
      const endLabel = end.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      return `${startLabel}–${endLabel}`;
    }
    case "month":
      return anchor.toLocaleString("en-US", {
        month: "long",
        year: "numeric",
      });
  }
}
