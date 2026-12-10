"use client";

import { type WorkspaceCalendar } from "@systemcraft/shared";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Dialog,
  DialogTrigger,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { AddCalendarDialog } from "./add-calendar-dialog";
import { CalendarAccountsDialog } from "./calendar-accounts-dialog";
import { CalendarDot } from "./calendar-scope";
import { CalendarSettingsDialog } from "./calendar-settings-dialog";

function CalendarRow({ calendar }: { calendar: WorkspaceCalendar }) {
  const t = useTranslations("appointments");
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={<Button type="button" variant="ghost" />}
          aria-label={t("calendars.settingsFor", { name: calendar.name })}
          className="flex h-auto w-full justify-start gap-2.5 px-0 py-3 text-start"
        >
          <CalendarDot color={calendar.color} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">
              {calendar.name}
            </span>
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
        </DialogTrigger>
        {open ? (
          <CalendarSettingsDialog
            calendar={calendar}
            onRemoved={() => setOpen(false)}
          />
        ) : null}
      </Dialog>
    </li>
  );
}

/** Every calendar the workspace uses, with what each one does. */
export function CalendarsSection() {
  const t = useTranslations("appointments");
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const { data: accounts } = useSuspenseQuery(
    orpc.workspaceCalendars.connections.queryOptions(),
  );
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  // Back from Microsoft sign-in: open the add-calendar step straight away.
  const [adding, setAdding] = useState(
    () => searchParams.get("microsoft") === "connected",
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("microsoft");
    if (!result) return;
    url.searchParams.delete("microsoft");
    window.history.replaceState(null, "", url);
    if (result === "connected") {
      toast.success(t("calendars.microsoftConnected"));
      void queryClient.invalidateQueries({
        queryKey: orpc.workspaceCalendars.key(),
      });
    } else {
      toast.error(t("calendars.microsoftFailed"));
    }
  }, [queryClient, searchParams, t]);

  return (
    <section
      id="calendars"
      aria-label={t("calendars.title")}
      className="flex flex-col gap-3 rounded-xl border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t("calendars.title")}</h2>
        {status.connected || accounts.items.length > 0 ? (
          <CalendarAccountsDialog
            googleConnected={status.connected}
            accounts={accounts.items}
            onReconnect={() => setAdding(true)}
          />
        ) : null}
      </div>
      {calendars.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {t("calendars.empty")}
        </p>
      ) : (
        <ul className="flex flex-col">
          {calendars.map((calendar) => (
            <CalendarRow key={calendar.id} calendar={calendar} />
          ))}
        </ul>
      )}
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
