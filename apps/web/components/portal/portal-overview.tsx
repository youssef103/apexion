"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Card } from "@systemcraft/design-system/components";
import { ArrowRightIcon, CalendarIcon, FileIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { formatFileSize, splitAppointments } from "@/lib/sites/portal-ui";
import { AppointmentStatus } from "./portal-status";

const card =
  "rounded-xl outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none";

export function PortalOverview() {
  const t = useTranslations("sites");
  const locale = useLocale();
  const { data } = useSuspenseQuery(orpc.portal.overview.queryOptions());
  const [now] = useState(() => Date.now());
  const { upcoming } = splitAppointments(data.appointments, now);
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("portal.visitor.welcomeTitle")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("portal.visitor.welcomeSubtitle")}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/portal/files" className={card}>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">
              {t("portal.visitor.sharedFiles")}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {data.files.length}
            </p>
          </Card>
        </Link>
        <Link href="/portal/appointments" className={card}>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">
              {t("portal.visitor.upcomingCount")}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {upcoming.length}
            </p>
          </Card>
        </Link>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">
            {t("portal.visitor.portalInvite")}
          </p>
          <p className="mt-1 truncate text-sm">{data.session.inviteLabel}</p>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {t("portal.visitor.recentFiles")}
            </h2>
            {data.files.length > 0 ? (
              <Link
                href="/portal/files"
                className="inline-flex items-center gap-1 rounded-sm text-sm text-brand outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t("portal.visitor.viewAll")}
                <ArrowRightIcon
                  className="size-3.5 rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            ) : null}
          </div>
          {data.files.length === 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2 py-6 text-center">
              <FileIcon
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {t("portal.visitor.noFilesShared")}
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y">
              {data.files.slice(0, 5).map((file) => (
                <li
                  key={file.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{file.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                    </span>
                  </span>
                  <a
                    className="shrink-0 rounded-sm text-brand outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    href={file.downloadUrl}
                    download={file.name}
                    aria-label={t("portal.visitor.downloadNamed", {
                      name: file.name,
                    })}
                  >
                    {t("portal.download")}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {t("portal.visitor.upcoming")}
            </h2>
            {data.appointments.length > 0 ? (
              <Link
                href="/portal/appointments"
                className="inline-flex items-center gap-1 rounded-sm text-sm text-brand outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t("portal.visitor.viewAll")}
                <ArrowRightIcon
                  className="size-3.5 rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            ) : null}
          </div>
          {upcoming.length === 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2 py-6 text-center">
              <CalendarIcon
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {t("portal.visitor.noUpcoming")}
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y">
              {upcoming.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {dateTime.format(new Date(item.startAt))}
                    </span>
                  </span>
                  <AppointmentStatus status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
