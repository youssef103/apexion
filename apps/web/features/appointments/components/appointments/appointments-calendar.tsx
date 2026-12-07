"use client";

import {
  LoadingRegion,
  SkeletonHeading,
  SkeletonTable,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";
import type {
  Appointment,
  AppointmentStatus,
  OwnerAppointment,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { AppointmentRow, type Range } from "./appointments-list";
import {
  calendarDates,
  calendarPeriodLabel,
  dateKeyAtInstant,
  moveCalendarAnchor,
  type CalendarView,
} from "@/features/appointments/client/appointments/calendar";
import { formatClock } from "./format";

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
  return { upcoming, past, timezone: settings.schedule.timezone };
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
  anchorDate,
  onAnchorDateChange,
  preferredMonthDay,
  onPreferredMonthDayChange,
}: {
  view: CalendarView;
  anchorDate: string | null;
  onAnchorDateChange: (date: string) => void;
  preferredMonthDay: number | null;
  onPreferredMonthDayChange: (day: number) => void;
}) {
  const t = useTranslations("appointments");
  const viewLabels: Record<"day" | "week" | "month", string> = {
    day: t("list.viewDay"),
    week: t("list.viewWeek"),
    month: t("list.viewMonth"),
  };
  const { upcoming, past, timezone } = useAppointmentsData();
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
      <LoadingRegion
        label={t("calendar.loading")}
        className="flex flex-col gap-5 p-4 md:p-5"
      >
        <SkeletonHeading />
        <SkeletonTable columns={view === "day" ? 1 : 7} rows={5} />
      </LoadingRegion>
    );
  }

  const currentAnchor = anchorDate;
  const dates = calendarDates(view, currentAnchor);
  const appointments = [...past, ...upcoming].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  );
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
    <div className="flex min-w-0 flex-col gap-5 p-4 md:gap-6 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">
            {calendarPeriodLabel(view, currentAnchor)}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("calendar.timesIn", { timezone })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("calendar.previousView", { view: viewLabels[view] })}
            onClick={() => movePeriod(-1)}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <Button type="button" variant="outline" onClick={showToday}>
            {t("calendar.today")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("calendar.nextView", { view: viewLabels[view] })}
            onClick={() => movePeriod(1)}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
      </div>

      {view !== "day" ? (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div
            className={cn(
              "grid grid-cols-7 gap-px bg-border",
              view === "week" && "hidden sm:grid",
            )}
          >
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
          <div
            className={cn(
              "grid gap-px bg-border",
              view === "week" ? "grid-cols-1 sm:grid-cols-7" : "grid-cols-7",
            )}
          >
            {dates.map((date) => {
              const dayAppointments = appointmentsByDate.get(date) ?? [];
              const isOutsideMonth =
                view === "month" && date.slice(0, 7) !== activeMonth;
              const previewLimit = view === "month" ? 2 : 4;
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
                    "min-w-0 bg-card p-3 text-left transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring",
                    view === "week" && "min-h-24 sm:min-h-36",
                    view === "month" && "min-h-14 sm:min-h-24",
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
                        view === "month" &&
                          date === currentAnchor &&
                          "grid size-6 place-items-center rounded-full bg-primary text-primary-foreground",
                        view === "week" &&
                          date === currentAnchor &&
                          "rounded-md bg-primary/10 px-1.5 py-1 text-primary sm:grid sm:size-6 sm:place-items-center sm:rounded-full sm:bg-primary sm:px-0 sm:py-0 sm:text-primary-foreground",
                      )}
                    >
                      {view === "week" ? (
                        <>
                          <span className="sm:hidden">
                            {calendarPeriodLabel("day", date)}
                          </span>
                          <span className="hidden sm:inline">
                            {date.slice(-2)}
                          </span>
                        </>
                      ) : (
                        date.slice(-2)
                      )}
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
      ) : null}

      <section aria-labelledby="calendar-day-appointments">
        <h4 id="calendar-day-appointments" className="mb-2 text-sm font-medium">
          {calendarPeriodLabel("day", currentAnchor)}
        </h4>
        {selectedAppointments.length ? (
          <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            {selectedAppointments.map((appointment) => (
              <AppointmentRow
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
          <Empty className="rounded-xl bg-card py-8 ring-1 ring-foreground/10">
            <EmptyHeader>
              <EmptyTitle>{t("calendar.emptyTitle")}</EmptyTitle>
              <EmptyDescription>
                {t("calendar.emptyDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </div>
  );
}
