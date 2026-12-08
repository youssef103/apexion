"use client";

import { useTranslations } from "next-intl";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { formatSlot } from "./format";
import { ConnectCallbackNotice, ConnectSection } from "./connect-section";
import { BookingSettingsSection, noticeLabel } from "./booking-settings";
import { AppointmentTypesSection } from "./appointment-types";
import { CalendarBlocksSection } from "./calendar-blocks";
import { NewAppointmentDialog } from "./new-appointment";
import { AppointmentsSection, type AppointmentView } from "./appointments-list";
import { AppointmentsCalendar } from "./appointments-calendar";
import {
  CalendarScopeProvider,
  useCalendarScope,
} from "../calendars/calendar-scope";
import { CalendarSwitcher } from "../calendars/calendar-switcher";
import { CalendarHours } from "../calendars/calendar-hours";
import { CALENDARS_ROUTE } from "../calendars/calendars-manager-screen";
import { CalendarsSection } from "../calendars/calendars-section";
import { NextUp } from "../calendars/next-up";

function BookingOverview() {
  const t = useTranslations("appointments");
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const {
    data: { appointments },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "upcoming" },
    }),
  );
  const {
    data: { types },
  } = useSuspenseQuery(orpc.appointments.listTypes.queryOptions());

  const { calendars, calendarOf } = useCalendarScope();
  const activeAppointments = appointments.filter(
    (appointment) => appointment.status !== "cancelled",
  );
  const nextAppointment = activeAppointments[0];
  const activeTypes = types.filter((type) => type.status === "active").length;
  const timezone = settings.schedule.timezone;
  const defaultCalendar = calendars.find((calendar) => calendar.isDefault);
  const nextCalendar = nextAppointment ? calendarOf(nextAppointment) : null;
  const metrics = [
    {
      label: t("screen.nextAppointment"),
      value: nextAppointment
        ? formatSlot(nextAppointment.start, nextAppointment.end, timezone)
        : t("screen.noUpcomingBookings"),
      hint: nextAppointment
        ? [
            nextAppointment.visitorName,
            calendars.length > 1 ? nextCalendar?.name : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : null,
      className: "text-lg tabular-nums",
    },
    {
      label: t("screen.upcoming"),
      value: String(activeAppointments.length),
      hint: calendars.length > 1 ? t("screen.acrossCalendars") : null,
      className: "text-xl tabular-nums",
    },
    {
      label: t("screen.activeTypes"),
      value: String(activeTypes),
      hint:
        calendars.length > 1 && defaultCalendar
          ? t("screen.booksInto", { name: defaultCalendar.name })
          : null,
      className: "text-xl tabular-nums",
    },
    {
      label: t("screen.bookingWindow"),
      value: t("screen.days", { count: settings.horizonDays }),
      hint:
        settings.minNoticeMinutes === 0
          ? t("settings.noMinimumNotice")
          : t("screen.noticeDuration", {
              duration: noticeLabel(settings.minNoticeMinutes, t),
            }),
      className: "text-xl tabular-nums",
    },
  ];

  return (
    <dl
      aria-label={t("screen.bookingOverview")}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border @3xl:grid-cols-4"
    >
      {metrics.map(({ label, value, hint, className }) => (
        <div key={label} className="min-w-0 bg-card px-4 py-4 md:px-5">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={`mt-1 font-semibold ${className}`} title={value}>
            {value}
          </dd>
          {hint ? (
            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** Asks for the Google connection until there is one; the calendars page owns it afterwards. */
function ConnectPrompt() {
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  return status.connected ? null : <ConnectSection />;
}

export function AppointmentsScreen() {
  const t = useTranslations("appointments");
  const [appointmentView, setAppointmentView] =
    useState<AppointmentView>("month");
  const [calendarAnchor, setCalendarAnchor] = useState<string | null>(null);
  const [preferredMonthDay, setPreferredMonthDay] = useState<number | null>(
    null,
  );
  const [creating, setCreating] = useState(false);
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );

  return (
    <CalendarScopeProvider>
      <div className="@container mx-auto flex w-full max-w-400 flex-1 flex-col gap-5 px-4 py-6 lg:gap-6 lg:px-6 lg:py-8">
        <ConnectCallbackNotice />
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="flex max-w-2xl flex-col gap-1.5">
            <h1 className="font-display text-2xl tracking-[-0.03em]">
              {t("title")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("screen.description")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {status.bookingId ? (
              <a
                href={`/book/${status.bookingId}`}
                target="_blank"
                rel="noreferrer"
                className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {t("connect.openPublicBooking")}
              </a>
            ) : null}
            <Button
              type="button"
              variant="outline"
              nativeButton={false}
              render={<Link href="/dashboard/appointments/widgets" />}
            >
              {t("calendars.bookingWidgets")}
            </Button>
            <Button type="button" onClick={() => setCreating(true)}>
              <PlusIcon data-icon="inline-start" aria-hidden />
              {t("newAppointment.title")}
            </Button>
          </div>
        </div>
        <ConnectPrompt />
        <CalendarSwitcher />
        <BookingOverview />
        <div className="grid min-w-0 gap-5 lg:gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(17rem,26%)] @4xl:items-start">
          <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
            <AppointmentsSection
              view={appointmentView}
              onViewChange={setAppointmentView}
              renderCalendar={(viewControls) => (
                <AppointmentsCalendar
                  view={appointmentView === "list" ? "week" : appointmentView}
                  viewControls={viewControls}
                  anchorDate={calendarAnchor}
                  onAnchorDateChange={setCalendarAnchor}
                  preferredMonthDay={preferredMonthDay}
                  onPreferredMonthDayChange={setPreferredMonthDay}
                />
              )}
            />
            <AppointmentTypesSection />
          </div>
          <aside className="flex min-w-0 flex-col gap-5 lg:gap-6">
            <NextUp />
            <CalendarsSection manageHref={CALENDARS_ROUTE} />
            <BookingSettingsSection
              renderCalendarHours={(calendar, editShared) => (
                <CalendarHours calendar={calendar} onEditShared={editShared} />
              )}
            />
            <CalendarBlocksSection />
          </aside>
        </div>
        <NewAppointmentDialog open={creating} onOpenChange={setCreating} />
      </div>
    </CalendarScopeProvider>
  );
}
