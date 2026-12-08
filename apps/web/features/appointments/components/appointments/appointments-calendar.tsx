"use client";

import {
  LoadingRegion,
  SkeletonHeading,
  SkeletonTable,
} from "@/components/loading/loading-layouts";
import { useFormatter, useTranslations } from "next-intl";
import type {
  Appointment,
  AppointmentStatus,
  OwnerAppointment,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { AppointmentRow, type Range } from "./appointments-list";
import { useCalendarScope } from "../calendars/calendar-scope";
import {
  calendarDates,
  calendarPeriodLabel,
  dateKeyAtInstant,
  firstOpeningMinute,
  moveCalendarAnchor,
  type CalendarView,
} from "@/features/appointments/client/appointments/calendar";
import { formatClock } from "./format";
import { TimeGrid } from "./time-grid";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function appointmentStatusLabel(
  status: AppointmentStatus,
  t: ReturnType<typeof useTranslations>,
): string {
  switch (status) {
    case "pending":
    case "confirmed":
    case "cancelled":
      return t(`status.${status}`);
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function appointmentRange(appointment: Appointment): Range {
  return Date.parse(appointment.start) >= Date.now() ? "upcoming" : "past";
}

function useAppointmentsData() {
  const {
    data: { appointments: upcoming },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "upcoming" },
    }),
  );
  const {
    data: { appointments: past },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  return { upcoming, past, schedule: settings.schedule };
}

function useCalendarFocus(anchorDate: string | null, view: CalendarView) {
  const selectedDayRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);
  const requestFocus = useCallback(() => {
    pendingFocus.current = true;
  }, []);
  useEffect(() => {
    if (!pendingFocus.current) return;
    selectedDayRef.current?.focus();
    pendingFocus.current = false;
  }, [anchorDate, view]);
  return { selectedDayRef, requestFocus };
}

function groupAppointmentsByDate(
  appointments: OwnerAppointment[],
  timezone: string,
): Map<string, OwnerAppointment[]> {
  const byDate = new Map<string, OwnerAppointment[]>();
  for (const appointment of appointments) {
    const date = dateKeyAtInstant(appointment.start, timezone);
    const dayAppointments = byDate.get(date) ?? [];
    dayAppointments.push(appointment);
    byDate.set(date, dayAppointments);
  }
  return byDate;
}

export function AppointmentsCalendar({
  view,
  viewControls,
  anchorDate,
  onAnchorDateChange,
  preferredMonthDay,
  onPreferredMonthDayChange,
}: {
  view: CalendarView;
  viewControls: ReactNode;
  anchorDate: string | null;
  onAnchorDateChange: (date: string) => void;
  preferredMonthDay: number | null;
  onPreferredMonthDayChange: (day: number) => void;
}) {
  const t = useTranslations("appointments");
  const format = useFormatter();
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const viewLabels: Record<"day" | "week" | "month", string> = {
    day: t("list.viewDay"),
    week: t("list.viewWeek"),
    month: t("list.viewMonth"),
  };
  const { upcoming, past, schedule } = useAppointmentsData();
  const timezone = schedule.timezone;
  const scope = useCalendarScope();
  const [staleRemoteEvents, setStaleRemoteEvents] = useState<Set<string>>(
    new Set(),
  );
  const { selectedDayRef, requestFocus } = useCalendarFocus(anchorDate, view);

  useEffect(() => {
    const initialDate =
      anchorDate ?? dateKeyAtInstant(new Date().toISOString(), timezone);
    if (!anchorDate) {
      onAnchorDateChange(initialDate);
    }
    if (preferredMonthDay === null) {
      onPreferredMonthDayChange(Number(initialDate.slice(-2)));
    }
  }, [
    anchorDate,
    onAnchorDateChange,
    onPreferredMonthDayChange,
    preferredMonthDay,
    timezone,
  ]);

  if (!anchorDate) {
    return (
      <>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 md:px-5">
          <h2 className="text-base font-semibold">{t("list.schedule")}</h2>
          {viewControls}
        </header>
        <LoadingRegion
          label={t("calendar.loading")}
          className="flex flex-col gap-5 p-4 md:p-5"
        >
          <SkeletonHeading />
          <SkeletonTable columns={view === "day" ? 1 : 7} rows={5} />
        </LoadingRegion>
      </>
    );
  }

  const currentAnchor = anchorDate;
  const dates = calendarDates(view, currentAnchor);
  const calendarHours =
    scope.calendars.find((calendar) => calendar.id === scope.filterId)
      ?.bookingSettings?.schedule ?? schedule;
  const appointments = [...past, ...upcoming]
    .filter(scope.matches)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const appointmentsByDate = groupAppointmentsByDate(appointments, timezone);
  const selectedAppointments = appointmentsByDate.get(currentAnchor) ?? [];
  const activeMonth = currentAnchor.slice(0, 7);

  function movePeriod(amount: number) {
    const nextDate = moveCalendarAnchor(
      view,
      currentAnchor,
      amount,
      preferredMonthDay ?? Number(currentAnchor.slice(-2)),
    );
    if (view !== "month") {
      onPreferredMonthDayChange(Number(nextDate.slice(-2)));
    }
    onAnchorDateChange(nextDate);
  }

  function showToday() {
    const today = dateKeyAtInstant(new Date().toISOString(), timezone);
    onPreferredMonthDayChange(Number(today.slice(-2)));
    onAnchorDateChange(today);
  }

  function moveFromKeyboard(key: string) {
    const amount =
      key === "ArrowLeft"
        ? -1
        : key === "ArrowRight"
          ? 1
          : key === "ArrowUp"
            ? -7
            : key === "ArrowDown"
              ? 7
              : null;
    if (amount === null) return;

    requestFocus();
    const nextDate = moveCalendarAnchor("day", currentAnchor, amount);
    onPreferredMonthDayChange(Number(nextDate.slice(-2)));
    onAnchorDateChange(nextDate);
  }

  function markStaleRemoteEvent(id: string) {
    setStaleRemoteEvents((previous) => new Set(previous).add(id));
  }

  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 md:px-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 className="text-base font-semibold">{t("list.schedule")}</h2>
          <p aria-live="polite" className="text-[13px] text-muted-foreground">
            {calendarPeriodLabel(view, currentAnchor)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {viewControls}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={t("calendar.previousView", {
                view: viewLabels[view],
              })}
              onClick={() => movePeriod(-1)}
            >
              <ChevronLeftIcon className="rtl:rotate-180" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={showToday}
            >
              {t("calendar.today")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={t("calendar.nextView", { view: viewLabels[view] })}
              onClick={() => movePeriod(1)}
            >
              <ChevronRightIcon className="rtl:rotate-180" aria-hidden />
            </Button>
          </div>
        </div>
      </header>

      {view === "month" ? (
        <div className="overflow-hidden">
          <div className="grid grid-cols-7 gap-px bg-border">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="bg-muted/50 px-1 py-2 text-center text-xs font-medium text-muted-foreground sm:px-2"
              >
                <span className="sm:hidden">
                  {t(`weekdaysShort.${day.toLowerCase()}`).slice(0, 1)}
                </span>
                <span className="hidden sm:inline">
                  {t(`weekdaysShort.${day.toLowerCase()}`)}
                </span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px border-t bg-border">
            {dates.map((date) => {
              const dayAppointments = appointmentsByDate.get(date) ?? [];
              const isOutsideMonth = date.slice(0, 7) !== activeMonth;
              const previewLimit = 2;
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={t("calendar.dayAppointments", {
                    date: calendarPeriodLabel("day", date),
                    count: dayAppointments.length,
                  })}
                  aria-pressed={date === currentAnchor}
                  tabIndex={date === currentAnchor ? 0 : -1}
                  ref={date === currentAnchor ? selectedDayRef : undefined}
                  onKeyDown={(event) => {
                    if (event.key.startsWith("Arrow")) {
                      event.preventDefault();
                      moveFromKeyboard(event.key);
                    }
                  }}
                  onClick={() => {
                    onPreferredMonthDayChange(Number(date.slice(-2)));
                    onAnchorDateChange(date);
                  }}
                  className={cn(
                    "min-h-14 min-w-0 bg-card p-2 text-start transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-24",
                    date === currentAnchor &&
                      "bg-primary/5 hover:bg-primary/10",
                    isOutsideMonth && "text-muted-foreground/60",
                  )}
                >
                  <span className="flex items-center justify-between gap-1">
                    <time
                      dateTime={date}
                      aria-label={calendarPeriodLabel("day", date)}
                      className={cn(
                        "text-xs font-medium tabular-nums",
                        date === currentAnchor &&
                          "grid size-6 place-items-center rounded-full bg-primary text-primary-foreground",
                      )}
                    >
                      {date.slice(-2)}
                    </time>
                    {dayAppointments.length ? (
                      <span className="text-xs text-muted-foreground">
                        <span className="sm:hidden">
                          {dayAppointments.length}
                        </span>
                        <span className="hidden sm:inline">
                          {t("calendar.booked", {
                            count: dayAppointments.length,
                          })}
                        </span>
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-2 flex flex-col gap-1">
                    {dayAppointments
                      .slice(0, previewLimit)
                      .map((appointment) => (
                        <span
                          key={appointment.id}
                          title={t("calendar.appointmentTitle", {
                            status: appointmentStatusLabel(
                              appointment.status,
                              t,
                            ),
                            time: formatClock(appointment.start, timezone),
                            name: appointment.visitorName,
                          })}
                          style={
                            scope.calendars.length > 1 &&
                            scope.calendarOf(appointment)
                              ? {
                                  borderInlineStart: `3px solid ${scope.calendarOf(appointment)!.color}`,
                                }
                              : undefined
                          }
                          className={cn(
                            "hidden truncate rounded-md px-1.5 py-1 text-[11px] leading-tight sm:block",
                            appointment.status === "cancelled"
                              ? "bg-muted text-muted-foreground line-through"
                              : appointment.status === "pending"
                                ? "bg-warning/10 text-warning-text"
                                : "bg-primary/10 text-foreground",
                          )}
                        >
                          {appointmentStatusLabel(appointment.status, t)} ·{" "}
                          {formatClock(appointment.start, timezone)}{" "}
                          {appointment.visitorName}
                        </span>
                      ))}
                    {dayAppointments.length > previewLimit ? (
                      <span className="hidden px-1 text-[11px] text-muted-foreground sm:block">
                        {t("calendar.more", {
                          count: dayAppointments.length - previewLimit,
                        })}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <TimeGrid
          dates={dates}
          focusDate={currentAnchor}
          openingMinute={firstOpeningMinute(
            currentAnchor,
            timezone,
            calendarHours,
          )}
          appointmentsByDate={appointmentsByDate}
          timezone={timezone}
          renderDay={(date, count, isToday) => (
            <Button
              type="button"
              variant="ghost"
              aria-label={t("calendar.dayAppointments", {
                date: calendarPeriodLabel("day", date),
                count,
              })}
              aria-pressed={date === currentAnchor}
              aria-current={isToday ? "date" : undefined}
              tabIndex={date === currentAnchor ? 0 : -1}
              ref={date === currentAnchor ? selectedDayRef : undefined}
              onKeyDown={(event) => {
                if (!event.key.startsWith("Arrow")) return;
                event.preventDefault();
                moveFromKeyboard(event.key);
              }}
              onClick={() => {
                onPreferredMonthDayChange(Number(date.slice(-2)));
                onAnchorDateChange(date);
              }}
              className="h-12 w-full justify-center rounded-none px-1 text-xs focus-visible:relative focus-visible:z-10"
            >
              <span className="text-muted-foreground">
                {format.dateTime(new Date(`${date}T00:00:00Z`), {
                  weekday: "short",
                  timeZone: "UTC",
                })}
              </span>
              <time
                dateTime={date}
                className={cn(
                  "grid size-6 place-items-center rounded-full font-semibold tabular-nums",
                  date === currentAnchor &&
                    "bg-primary text-primary-foreground",
                )}
              >
                {format.number(Number(date.slice(-2)))}
              </time>
            </Button>
          )}
          onAppointmentSelect={(date) => {
            onPreferredMonthDayChange(Number(date.slice(-2)));
            onAnchorDateChange(date);
            detailsHeading.current?.focus();
          }}
        />
      )}

      <p className="border-t px-4 py-3 text-xs text-muted-foreground md:px-5">
        {t("calendar.timesIn", { timezone })}
      </p>

      <section
        aria-labelledby="calendar-day-appointments"
        className="border-t p-4 md:p-5"
      >
        <h3
          id="calendar-day-appointments"
          ref={detailsHeading}
          tabIndex={-1}
          className="mb-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
        >
          {calendarPeriodLabel("day", currentAnchor)}
        </h3>
        {selectedAppointments.length ? (
          <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            {selectedAppointments.map((appointment) => (
              <AppointmentRow
                detailed
                key={appointment.id}
                appointment={appointment}
                range={appointmentRange(appointment)}
                timezone={timezone}
                staleRemoteEvent={staleRemoteEvents.has(appointment.id)}
                onStaleRemoteEvent={markStaleRemoteEvent}
              />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            {t("calendar.emptyTitle")}
          </p>
        )}
      </section>
    </div>
  );
}
