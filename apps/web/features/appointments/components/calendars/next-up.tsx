"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { AppointmentRow } from "../appointments/appointments-list";
import { useCalendarScope } from "./calendar-scope";

/** The next active booking in the calendars in view, with its actions. */
export function NextUp() {
  const t = useTranslations("appointments");
  const scope = useCalendarScope();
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
  const { data: past } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );
  const pastCount = past.appointments.filter(scope.matches).length;
  const [stale, setStale] = useState<Set<string>>(new Set());
  const next = appointments.find(
    (appointment) =>
      appointment.status !== "cancelled" && scope.matches(appointment),
  );

  return (
    <section
      aria-label={t("calendars.nextUp")}
      className="flex flex-col gap-3 rounded-xl border bg-card p-5"
    >
      <h2 className="text-base font-semibold">{t("calendars.nextUp")}</h2>
      {next ? (
        <ul>
          <AppointmentRow
            featured
            appointment={next}
            range="upcoming"
            timezone={settings.schedule.timezone}
            staleRemoteEvent={stale.has(next.id)}
            onStaleRemoteEvent={(id) =>
              setStale((current) => new Set(current).add(id))
            }
          />
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          {t("screen.noUpcomingBookings")}
        </p>
      )}
      <dl className="flex items-center justify-between gap-3 border-t pt-3 text-[13px]">
        <dt>{t("list.pastAppointments")}</dt>
        <dd className="text-muted-foreground tabular-nums">{pastCount}</dd>
      </dl>
    </section>
  );
}
