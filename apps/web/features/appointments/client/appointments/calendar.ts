import { Temporal } from "temporal-polyfill";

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
