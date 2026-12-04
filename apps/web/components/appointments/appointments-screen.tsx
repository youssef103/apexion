"use client";

import { useTranslations } from "next-intl";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { formatSlot } from "./format";
import { ConnectSection } from "./connect-section";
import { BookingSettingsSection } from "./booking-settings";
import { AppointmentTypesSection } from "./appointment-types";
import { CalendarBlocksSection } from "./calendar-blocks";
import { NewAppointmentSection } from "./new-appointment";
import { AppointmentsSection, type AppointmentView } from "./appointments-list";
import { AppointmentsCalendar } from "./appointments-calendar";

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

  const activeAppointments = appointments.filter(
    (appointment) => appointment.status !== "cancelled",
  );
  const nextAppointment = activeAppointments[0];
  const activeTypes = types.filter((type) => type.status === "active").length;
  const timezone = settings.schedule.timezone;
  const metrics = [
    {
      label: t("screen.nextAppointment"),
      value: nextAppointment
        ? formatSlot(nextAppointment.start, nextAppointment.end, timezone)
        : t("screen.noUpcomingBookings"),
      className: "text-sm",
    },
    {
      label: t("screen.upcoming"),
      value: String(activeAppointments.length),
      className: "text-xl tabular-nums",
    },
    {
      label: t("screen.activeTypes"),
      value: String(activeTypes),
      className: "text-xl tabular-nums",
    },
    {
      label: t("screen.bookingWindow"),
      value: t("screen.days", { count: settings.horizonDays }),
      className: "text-xl tabular-nums",
    },
  ];

  return (
    <dl
      aria-label={t("screen.bookingOverview")}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10 @4xl:grid-cols-4"
    >
      {metrics.map(({ label, value, className }) => (
        <div key={label} className="min-w-0 bg-card px-4 py-3.5 md:px-5">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd
            className={`mt-1 truncate font-semibold ${className}`}
            title={value}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AppointmentsScreen() {
  const t = useTranslations("appointments");
  const [appointmentView, setAppointmentView] =
    useState<AppointmentView>("list");
  const [calendarAnchor, setCalendarAnchor] = useState<string | null>(null);
  const [preferredMonthDay, setPreferredMonthDay] = useState<number | null>(
    null,
  );

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("screen.description")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          nativeButton={false}
          render={<a href="#booking-schedule" />}
        >
          {t("screen.bookingSettings")}
        </Button>
      </div>
      <BookingOverview />
      <ConnectSection />
      <NewAppointmentSection />
      <div className="grid min-w-0 gap-6 @5xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)] @5xl:items-start">
        <AppointmentsSection
          view={appointmentView}
          onViewChange={setAppointmentView}
          calendar={
            <AppointmentsCalendar
              view={appointmentView === "list" ? "week" : appointmentView}
              anchorDate={calendarAnchor}
              onAnchorDateChange={setCalendarAnchor}
              preferredMonthDay={preferredMonthDay}
              onPreferredMonthDayChange={setPreferredMonthDay}
            />
          }
        />
        <aside className="flex min-w-0 flex-col gap-6">
          <CalendarBlocksSection />
          <BookingSettingsSection />
          <AppointmentTypesSection />
        </aside>
      </div>
    </div>
  );
}
