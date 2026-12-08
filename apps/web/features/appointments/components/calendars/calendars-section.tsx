"use client";

import { type WorkspaceCalendar } from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge, Button } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { AddCalendarDialog } from "./add-calendar-dialog";
import { CalendarDot } from "./calendar-scope";
import { CalendarSettingsDialog } from "./calendar-settings-dialog";

function CalendarRow({
  calendar,
  onOpen,
}: {
  calendar: WorkspaceCalendar;
  onOpen: () => void;
}) {
  const t = useTranslations("appointments");
  return (
    <li className="border-t">
      <Button
        type="button"
        variant="ghost"
        title={t("calendars.settingsFor", { name: calendar.name })}
        onClick={onOpen}
        className="flex h-auto w-full justify-start gap-2.5 px-0 py-3 text-start"
      >
        <CalendarDot color={calendar.color} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{calendar.name}</span>
          <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <CalendarProviderIcon
              provider={calendar.provider}
              className="size-3"
            />
            <span className="truncate">
              {t(`calendars.provider.${calendar.provider}`)}
            </span>
          </span>
        </span>
        {calendar.isDefault ? (
          <Badge
            variant="outline"
            className="shrink-0 border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
          >
            {t("calendars.bookingsGoHere")}
          </Badge>
        ) : (
          <Badge variant="secondary" className="shrink-0">
            {calendar.readOnly
              ? t("calendars.readOnlyBadge")
              : t("connect.connected")}
          </Badge>
        )}
      </Button>
    </li>
  );
}

/** Every calendar the workspace uses, with what each one does. */
export function CalendarsSection({ manageHref }: { manageHref?: string }) {
  const t = useTranslations("appointments");
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const open = calendars.find((calendar) => calendar.id === openId) ?? null;

  return (
    <section
      id="calendars"
      aria-label={t("calendars.title")}
      className="flex flex-col gap-3 rounded-xl border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t("calendars.title")}</h2>
        {manageHref ? (
          <Link
            href={manageHref}
            className="text-[13px] font-medium underline underline-offset-4 hover:text-muted-foreground"
          >
            {t("calendars.manage")}
          </Link>
        ) : null}
      </div>
      {calendars.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {t("calendars.empty")}
        </p>
      ) : (
        <ul className="flex flex-col">
          {calendars.map((calendar) => (
            <CalendarRow
              key={calendar.id}
              calendar={calendar}
              onOpen={() => setOpenId(calendar.id)}
            />
          ))}
        </ul>
      )}
      {open ? (
        <CalendarSettingsDialog
          key={open.id}
          calendar={open}
          onOpenChange={(next) => {
            if (!next) setOpenId(null);
          }}
        />
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => setAdding(true)}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        {t("calendars.add")}
      </Button>
      {adding ? <AddCalendarDialog onOpenChange={setAdding} /> : null}
    </section>
  );
}
