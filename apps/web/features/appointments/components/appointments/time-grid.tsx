import {
  type ReactNode,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { Temporal } from "temporal-polyfill";
import type { OwnerAppointment } from "@systemcraft/shared";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useCalendarScope } from "../calendars/calendar-scope";
import { formatClock } from "./format";

const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const END_OF_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
const HOUR_HEIGHT = 3.25;
const VISIBLE_HOURS = 9;
const HOURS = Array.from({ length: HOURS_PER_DAY }, (_, hour) => hour);
const MINUTE_MS = 60_000;
const MIN_EVENT_MINUTES = 24;

function subscribeToClock(update: () => void) {
  let timeout: ReturnType<typeof setTimeout>;
  function scheduleTick() {
    timeout = setTimeout(
      () => {
        update();
        scheduleTick();
      },
      MINUTE_MS - (Date.now() % MINUTE_MS),
    );
  }
  scheduleTick();
  return () => clearTimeout(timeout);
}

function currentMinute() {
  return Math.floor(Date.now() / MINUTE_MS);
}

function minuteOfDay(time: Temporal.ZonedDateTime) {
  return time.hour * MINUTES_PER_HOUR + time.minute;
}

export function TimeGrid({
  dates,
  focusDate,
  openingMinute,
  appointmentsByDate,
  timezone,
  renderDay,
  onAppointmentSelect,
}: {
  dates: string[];
  focusDate: string;
  openingMinute: number | null;
  appointmentsByDate: ReadonlyMap<string, OwnerAppointment[]>;
  timezone: string;
  renderDay: (date: string, count: number, isToday: boolean) => ReactNode;
  onAppointmentSelect: (date: string) => void;
}) {
  const t = useTranslations("appointments");
  const locale = useLocale();
  const scope = useCalendarScope();
  const week = dates.length > 1;
  const scrollViewport = useRef<HTMLDivElement>(null);
  const timeAxis = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const viewport = scrollViewport.current;
    const axis = timeAxis.current;
    if (!viewport || !axis) return;
    const focusMinute =
      openingMinute ??
      minuteOfDay(
        Temporal.Instant.fromEpochMilliseconds(Date.now()).toZonedDateTimeISO(
          timezone,
        ),
      );
    const offset = (focusMinute / END_OF_DAY) * axis.offsetHeight;
    viewport.scrollTop =
      openingMinute !== null ? offset : offset - viewport.clientHeight / 2;
  }, [focusDate, openingMinute, timezone, week]);

  const hourFormat = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  });
  const minute = useSyncExternalStore(
    subscribeToClock,
    currentMinute,
    () => null,
  );
  const now =
    minute === null
      ? null
      : Temporal.Instant.fromEpochMilliseconds(
          minute * MINUTE_MS,
        ).toZonedDateTimeISO(timezone);
  const today = now?.toPlainDate().toString();
  const visibleNow = now && today && dates.includes(today) ? now : null;

  const days = dates.map((date) => {
    const laneEnds: number[] = [];
    const appointments = (appointmentsByDate.get(date) ?? [])
      .map((appointment) => {
        const start = Temporal.Instant.from(
          appointment.start,
        ).toZonedDateTimeISO(timezone);
        const end = Temporal.Instant.from(appointment.end).toZonedDateTimeISO(
          timezone,
        );
        const from = minuteOfDay(start);
        const to =
          end.toPlainDate().toString() === date
            ? Math.min(
                END_OF_DAY,
                Math.max(
                  from + appointment.typeDurationMinutes,
                  minuteOfDay(end),
                ),
              )
            : END_OF_DAY;
        return { appointment, from, to };
      })
      .sort((a, b) => a.from - b.from)
      .map((entry) => {
        // Short events share the same minimum visual height used below.
        const availableLane = laneEnds.findIndex((end) => end <= entry.from);
        const lane = availableLane === -1 ? laneEnds.length : availableLane;
        laneEnds[lane] = Math.max(entry.to, entry.from + MIN_EVENT_MINUTES);
        return { ...entry, lane };
      });
    return { date, appointments, lanes: laneEnds.length };
  });

  const columns = week
    ? "grid-cols-[3.75rem_repeat(7,minmax(0,1fr))]"
    : "grid-cols-[3.75rem_minmax(0,1fr)]";

  return (
    <div
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      role="region"
      aria-label={t("calendar.timeGrid")}
      tabIndex={week ? 0 : undefined}
    >
      <div className={week ? "min-w-156" : undefined}>
        <div
          className={cn(
            "grid [scrollbar-gutter:stable] overflow-hidden",
            columns,
          )}
        >
          <div aria-hidden className="border-e border-b bg-muted/25" />
          {days.map(({ date, appointments }) => (
            <div
              key={date}
              className="min-w-0 border-e border-b last:border-e-0"
            >
              {renderDay(date, appointments.length, date === today)}
            </div>
          ))}
        </div>
        <div
          ref={scrollViewport}
          role="group"
          aria-label={t("calendar.hours")}
          tabIndex={0}
          className="[scrollbar-gutter:stable] overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          style={{
            height: `${VISIBLE_HOURS * HOUR_HEIGHT}rem`,
          }}
        >
          <div className={cn("relative grid", columns)}>
            <div ref={timeAxis} aria-hidden className="border-e bg-muted/25">
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="px-2 pt-1.5 text-end text-xs text-muted-foreground tabular-nums"
                  style={{ height: `${HOUR_HEIGHT}rem` }}
                >
                  {hourFormat.format(Date.UTC(2000, 0, 1, hour))}
                </div>
              ))}
            </div>
            {days.map(({ date, appointments, lanes }) => (
              <div
                key={date}
                className="relative min-w-0 border-e last:border-e-0"
              >
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    aria-hidden
                    className="border-b last:border-b-0"
                    style={{ height: `${HOUR_HEIGHT}rem` }}
                  />
                ))}
                {appointments.map(({ appointment, from, to, lane }) => {
                  const calendar = scope.calendarOf(appointment);
                  const cancelled = appointment.status === "cancelled";
                  const pending = appointment.status === "pending";
                  const label = t("calendar.appointmentTitle", {
                    status: t(`status.${appointment.status}`),
                    time: formatClock(appointment.start, timezone),
                    name: appointment.visitorName,
                  });
                  return (
                    <button
                      key={appointment.id}
                      type="button"
                      onClick={() => onAppointmentSelect(date)}
                      title={`${appointment.typeTitle} · ${label}`}
                      aria-label={`${appointment.typeTitle} · ${label}`}
                      className={cn(
                        "absolute flex flex-col overflow-hidden rounded-md border bg-card px-1.5 py-0.5 text-start text-xs leading-tight hover:brightness-95 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring dark:hover:brightness-125",
                        cancelled &&
                          "bg-muted text-muted-foreground line-through",
                        pending &&
                          "border-warning/50 bg-warning/10 text-warning-text",
                      )}
                      style={{
                        top: `calc(${(from / MINUTES_PER_HOUR) * HOUR_HEIGHT}rem + 1px)`,
                        height: `max(2px, calc(${(Math.min(END_OF_DAY - from, Math.max(to - from, MIN_EVENT_MINUTES)) / MINUTES_PER_HOUR) * HOUR_HEIGHT}rem - 2px))`,
                        insetInlineStart: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                        ...(!cancelled &&
                          !pending && {
                            borderColor: `color-mix(in oklab, ${calendar?.color ?? "var(--primary)"} 55%, var(--border))`,
                            backgroundColor: `color-mix(in oklab, ${calendar?.color ?? "var(--primary)"} 18%, var(--card))`,
                          }),
                      }}
                    >
                      <span className="w-full truncate font-semibold">
                        {appointment.typeTitle}
                      </span>
                      {to - from >= 50 ? (
                        <span className="w-full truncate text-muted-foreground">
                          {appointment.visitorName}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
            {visibleNow ? (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                style={{
                  top: `${(minuteOfDay(visibleNow) / MINUTES_PER_HOUR) * HOUR_HEIGHT}rem`,
                }}
              >
                <time
                  dateTime={visibleNow.toInstant().toString()}
                  className="absolute start-1 rounded bg-primary px-1.5 py-0.5 text-xs leading-tight font-medium text-primary-foreground tabular-nums"
                >
                  <span className="sr-only">{t("calendar.currentTime")}: </span>
                  {hourFormat.format(
                    Date.UTC(2000, 0, 1, visibleNow.hour, visibleNow.minute),
                  )}
                </time>
                <span aria-hidden className="ms-15 h-px flex-1 bg-primary" />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
