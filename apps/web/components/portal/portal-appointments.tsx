"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Card } from "@systemcraft/design-system/components";
import { CalendarIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { splitAppointments } from "@/lib/sites/portal-ui";
import { AppointmentStatus } from "./portal-status";

type Item = {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  status: string;
  meetLink: string | null;
};

function AppointmentList({
  heading,
  items,
  dim = false,
}: {
  heading: string;
  items: Item[];
  dim?: boolean;
}) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <h2 className="text-sm font-medium text-muted-foreground">{heading}</h2>
      <Card className="py-0">
        <ul className="divide-y px-5">
          {items.map((item) => {
            const start = new Date(item.startAt);
            const end = new Date(item.endAt);
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className={dim ? "opacity-70" : undefined}>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {day.format(start)} · {time.format(start)} –{" "}
                    {time.format(end)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <AppointmentStatus status={item.status} />
                  {item.meetLink && !dim ? (
                    <a
                      className="rounded-sm text-brand outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                      href={item.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("portal.visitor.joinNamed", {
                        name: item.title,
                      })}
                    >
                      {t("portal.visitor.join")}
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

export function PortalAppointments() {
  const t = useTranslations("sites");
  const { data } = useSuspenseQuery(
    orpc.portal.clientAppointments.queryOptions(),
  );
  const [now] = useState(() => Date.now());
  const { upcoming, past } = splitAppointments(data, now);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        {t("portal.visitor.appointmentsTitle")}
      </h1>
      {data.length === 0 ? (
        <Card className="py-0">
          <div className="flex flex-col items-center gap-2 px-5 py-16 text-center">
            <CalendarIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">
              {t("portal.visitor.noAppointmentsTitle")}
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {t("portal.visitor.noAppointments")}
            </p>
          </div>
        </Card>
      ) : (
        <>
          {upcoming.length > 0 ? (
            <AppointmentList
              heading={t("portal.visitor.upcoming")}
              items={upcoming}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("portal.visitor.noUpcoming")}
            </p>
          )}
          {past.length > 0 ? (
            <AppointmentList
              heading={t("portal.visitor.past")}
              items={past}
              dim
            />
          ) : null}
        </>
      )}
    </div>
  );
}
