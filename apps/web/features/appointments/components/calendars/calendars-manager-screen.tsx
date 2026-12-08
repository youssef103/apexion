"use client";

import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { ChevronLeftIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { WORKSPACE_CALENDAR_PROVIDERS } from "@systemcraft/shared";
import { Badge, Button } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { ConnectSection } from "../appointments/connect-section";
import { AddCalendarDialog } from "./add-calendar-dialog";
import { upcomingAppointmentCount } from "./calendar-errors";
import { CalendarDetailPanel } from "./calendar-detail-panel";
import { CalendarDot } from "./calendar-scope";
import { ProviderMark } from "./provider-mark";

export const APPOINTMENTS_ROUTE = "/dashboard/appointments";
export const CALENDARS_ROUTE = "/dashboard/appointments/calendars";

function ProviderCard({
  provider,
  state,
  about,
  action,
}: {
  provider: string;
  state: string;
  about: string;
  action: React.ReactNode;
}) {
  const t = useTranslations("appointments");
  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex items-center gap-3">
        <ProviderMark provider={provider} className="size-9" />
        <div className="flex min-w-0 flex-col">
          <h2 className="text-sm font-semibold">
            {t(`calendars.provider.${provider}`)}
          </h2>
          <span className="text-[13px] text-muted-foreground">{state}</span>
        </div>
      </div>
      <p className="flex-1 text-[13px] text-muted-foreground">{about}</p>
      {action}
    </li>
  );
}

/** Where calendars are connected and what each one does. */
export function CalendarsManagerScreen() {
  const t = useTranslations("appointments");
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addStep, setAddStep] = useState<"provider" | "select" | null>(null);
  const queryClient = useQueryClient();
  const { data: accounts } = useSuspenseQuery(
    orpc.workspaceCalendars.connections.queryOptions(),
  );

  // Back from Microsoft sign-in: say how it went and drop the query param.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("microsoft");
    if (!result) return;
    url.searchParams.delete("microsoft");
    window.history.replaceState(null, "", url.toString());
    if (result === "connected") {
      toast.success(t("calendars.microsoftConnected"));
      void queryClient.invalidateQueries({
        queryKey: orpc.workspaceCalendars.key(),
      });
      setAddStep("provider");
    } else {
      toast.error(t("calendars.microsoftFailed"));
    }
  }, [queryClient, t]);

  const disconnect = useMutation(
    orpc.workspaceCalendars.disconnectConnection.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.key(),
        });
        toast.success(t("calendars.disconnectedToast"));
      },
      onError: (error) => {
        const count = upcomingAppointmentCount(error);
        toast.error(
          count === null
            ? t("calendars.disconnectFailed")
            : t("calendars.hasAppointments", { count }),
        );
      },
    }),
  );
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  const googleCount = calendars.filter(
    (calendar) => calendar.provider === "google",
  ).length;
  const selected =
    calendars.find((calendar) => calendar.id === selectedId) ??
    calendars[0] ??
    null;

  return (
    <div className="@container mx-auto flex w-full max-w-400 flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <Link
            href={APPOINTMENTS_ROUTE}
            className="inline-flex items-center gap-1 self-start text-[13px] text-muted-foreground hover:text-foreground"
          >
            <ChevronLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
            {t("title")}
          </Link>
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("calendars.title")}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("calendars.description")}
          </p>
        </div>
        <div
          className={
            status.connected ? "flex flex-wrap items-center gap-3" : "contents"
          }
        >
          <Button type="button" onClick={() => setAddStep("provider")}>
            <PlusIcon data-icon="inline-start" aria-hidden />
            {t("calendars.add")}
          </Button>
          <ConnectSection compact />
        </div>
      </div>

      <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-4">
        <ProviderCard
          provider="google"
          state={t("calendars.connectedCount", { count: googleCount })}
          about={t("calendars.provider.googleAbout")}
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setAddStep(status.connected ? "select" : "provider")
              }
            >
              {googleCount
                ? t("calendars.addAnotherGoogle")
                : t("calendars.add")}
            </Button>
          }
        />
        {WORKSPACE_CALENDAR_PROVIDERS.filter(
          (provider) => provider !== "google",
        ).map((provider) => {
          const count = calendars.filter(
            (calendar) => calendar.provider === provider,
          ).length;
          return (
            <ProviderCard
              key={provider}
              provider={provider}
              state={t("calendars.connectedCount", { count })}
              about={t(`calendars.provider.${provider}About`)}
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddStep("provider")}
                >
                  {count ? t("calendars.addAnother") : t("calendars.add")}
                </Button>
              }
            />
          );
        })}
      </ul>

      {accounts.items.length > 0 ? (
        <section
          aria-label={t("calendars.accounts")}
          className="flex flex-col overflow-hidden rounded-xl border bg-card"
        >
          <h2 className="px-5 py-4 text-base font-semibold">
            {t("calendars.accounts")}
          </h2>
          <ul className="divide-y border-t">
            {accounts.items.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap items-center gap-3 px-5 py-3"
              >
                <ProviderMark provider={account.provider} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium wrap-anywhere">
                    {account.label}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">
                    {account.needsReconnect
                      ? t("calendars.needsReconnect")
                      : t(`calendars.provider.${account.provider}`)}
                  </span>
                </span>
                {account.needsReconnect ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddStep("provider")}
                  >
                    {t("calendars.reconnect")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disconnect.isPending}
                  onClick={() =>
                    disconnect.mutate({ connectionId: account.id })
                  }
                >
                  {t("calendars.disconnect")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {selected ? (
        <div className="grid min-w-0 items-start gap-5 lg:gap-6 @3xl:grid-cols-[minmax(15rem,31%)_minmax(0,1fr)]">
          <section
            aria-label={t("calendars.connectedList")}
            className="flex flex-col overflow-hidden rounded-xl border bg-card"
          >
            <h2 className="px-5 py-4 text-base font-semibold">
              {t("calendars.connectedList")}
            </h2>
            <ul className="flex flex-col">
              {calendars.map((calendar) => (
                <li key={calendar.id} className="border-t">
                  <Button
                    type="button"
                    variant="ghost"
                    aria-current={calendar.id === selected.id}
                    aria-label={t("calendars.selectCalendar", {
                      name: calendar.name,
                    })}
                    onClick={() => setSelectedId(calendar.id)}
                    className="flex h-auto w-full items-start justify-start gap-3 rounded-none px-5 py-4 text-start whitespace-normal focus-visible:relative focus-visible:z-10 aria-[current=true]:bg-muted"
                  >
                    <CalendarDot color={calendar.color} className="mt-1.5" />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm font-semibold wrap-anywhere">
                        {calendar.name}
                      </span>
                      <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                        <CalendarProviderIcon
                          provider={calendar.provider}
                          className="size-3.5"
                        />
                        {t(`calendars.provider.${calendar.provider}`)}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {calendar.isDefault ? (
                          <Badge
                            variant="outline"
                            className="border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                          >
                            {t("calendars.bookingsGoHere")}
                          </Badge>
                        ) : null}
                        {calendar.blocksBusy ? (
                          <Badge variant="secondary">
                            {t("calendars.chipBusy")}
                          </Badge>
                        ) : null}
                        {calendar.showInSchedule ? (
                          <Badge variant="secondary">
                            {t("calendars.chipSchedule")}
                          </Badge>
                        ) : null}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="border-t px-5 py-3 text-[13px] text-muted-foreground">
              {t("calendars.orderNote")}
            </p>
          </section>
          <CalendarDetailPanel
            key={selected.id}
            calendar={selected}
            onRemoved={() => setSelectedId(null)}
          />
        </div>
      ) : (
        <p className="rounded-xl bg-card px-5 py-4 text-[13px] text-muted-foreground ring-1 ring-foreground/10">
          {t("calendars.empty")}
        </p>
      )}

      {addStep ? (
        <AddCalendarDialog
          initialStep={addStep}
          onOpenChange={(open) => {
            if (!open) setAddStep(null);
          }}
        />
      ) : null}
    </div>
  );
}
