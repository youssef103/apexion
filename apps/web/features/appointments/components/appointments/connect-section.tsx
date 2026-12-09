"use client";

import {
  type CalendarConnectionStatus,
  type DisconnectCalendarConnectionResult,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FieldError,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { formatCalendarDate } from "./format";
import { GoogleCalendarIcon } from "@/components/ui/calendar-provider-icon";

/** Connect results land here with `?calendar=connected|error`; surface them once. */
export function ConnectCallbackNotice() {
  const t = useTranslations("appointments");
  const searchParams = useSearchParams();
  const shown = useRef(false);

  useEffect(() => {
    const result = searchParams.get("calendar");
    if (!result || shown.current) return;
    shown.current = true;
    if (result === "connected") {
      toast.success(t("connect.connectedToast"), {
        id: "calendar-connect-result",
      });
    } else {
      toast.error(t("connect.connectFailedToast"), {
        id: "calendar-connect-result",
      });
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("calendar");
    window.history.replaceState(null, "", url);
  }, [searchParams, t]);

  return null;
}

function useDisconnectCalendar(onDisconnected: (revoked: boolean) => void) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const statusKey = orpc.calendarConnection.getStatus.queryKey();

  return useMutation({
    mutationFn: async () => {
      const [, result] = await safe<DisconnectCalendarConnectionResult>(
        client.calendarConnection.disconnect(),
      );
      if (!result) throw new Error(t("connect.disconnectFailed"));
      return result;
    },
    onSuccess: async (result) => {
      await queryClient.cancelQueries({ queryKey: statusKey });
      queryClient.setQueryData<CalendarConnectionStatus>(
        statusKey,
        (current) =>
          current
            ? {
                ...current,
                connected: false,
                calendarId: null,
                bookingId: null,
                calendarSummary: null,
                calendarTimezone: null,
                connectedAt: null,
              }
            : current,
      );
      void queryClient.invalidateQueries({
        queryKey: orpc.workspaceCalendars.key(),
      });
      onDisconnected(!result.revoked);
    },
  });
}

type Disconnect = ReturnType<typeof useDisconnectCalendar>;

function NotConfiguredRow() {
  const t = useTranslations("appointments");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <GoogleCalendarIcon className="size-5 shrink-0" />
        <div>
          <p className="text-sm font-medium">Google Calendar</p>
          <p className="text-[13px] text-muted-foreground">
            {t("connect.notConfigured")}
          </p>
        </div>
      </div>
    </div>
  );
}

function NotConnectedRow({ loose }: { loose: boolean }) {
  const t = useTranslations("appointments");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <GoogleCalendarIcon className="size-5 shrink-0" />
        <div>
          <p className="text-sm font-medium">{t("connect.notConnected")}</p>
          <p className="text-[13px] text-muted-foreground">
            {t("connect.connectHint")}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="form-secondary"
        nativeButton={false}
        render={<a href="/auth/google-calendar/start" />}
      >
        {t("connect.connectButton")}
      </Button>
      {loose ? (
        <p className="w-full text-[13px] text-muted-foreground">
          {t("connect.looseDisconnect")}
        </p>
      ) : null}
    </div>
  );
}

function ConnectedRow({
  status,
  disconnect,
  confirming,
  compact,
  onDialogOpenChange,
}: {
  status: CalendarConnectionStatus;
  disconnect: Disconnect;
  confirming: boolean;
  compact: boolean;
  onDialogOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("appointments");
  const bookingHref = status.bookingId ? `/book/${status.bookingId}` : null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {compact ? (
          bookingHref ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={bookingHref} target="_blank" rel="noreferrer" />}
            >
              {t("connect.openPublicBooking")}
            </Button>
          ) : null
        ) : (
          <div className="flex min-w-0 items-center gap-3">
            <GoogleCalendarIcon className="size-5 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">
                  {status.calendarSummary ?? t("connect.primaryCalendar")}
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  />
                  {t("connect.connected")}
                </span>
              </div>
              <p className="text-[13px] text-muted-foreground">
                {t("connect.bookingsCreateEvents")}
                {status.connectedAt
                  ? ` · ${t("connect.connectedOn", { date: formatCalendarDate(status.connectedAt) })}`
                  : ""}
              </p>
              <p className="text-xs break-all text-muted-foreground">
                {t("connect.calendarId", {
                  id: status.calendarId ?? "primary",
                })}
              </p>
            </div>
          </div>
        )}
        <Dialog open={confirming} onOpenChange={onDialogOpenChange}>
          <DialogTrigger
            render={
              <Button
                type="button"
                variant="outline"
                disabled={disconnect.isPending}
              />
            }
          >
            {t("connect.disconnect")}
          </DialogTrigger>
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle className="leading-snug">
                {t("connect.disconnectTitle")}
              </DialogTitle>
              <DialogDescription>
                {t("connect.disconnectDescription")}
              </DialogDescription>
            </DialogHeader>
            {disconnect.isError ? (
              <FieldError>{t("connect.disconnectFailed")}</FieldError>
            ) : null}
            <DialogFooter>
              <DialogClose
                render={<Button type="button" variant="outline" />}
                disabled={disconnect.isPending}
              >
                {t("common.cancel")}
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                disabled={disconnect.isPending}
                onClick={() => disconnect.mutate()}
              >
                {disconnect.isPending ? (
                  <Loader2Icon
                    className="animate-spin"
                    data-icon="inline-start"
                    aria-hidden
                  />
                ) : null}
                {t("connect.disconnect")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      {!compact && bookingHref ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="text-[13px] text-muted-foreground">
            {t("connect.publicBooking")}
          </span>
          <a
            href={bookingHref}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {t("connect.openPublicBooking")}
          </a>
        </div>
      ) : null}
    </>
  );
}

/** The workspace's Google Calendar connection: connect, status and disconnect. */
export function ConnectSection({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("appointments");
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [disconnectedLoosely, setDisconnectedLoosely] = useState(false);

  const disconnect = useDisconnectCalendar((revoked) => {
    setDisconnectedLoosely(!revoked);
    setConfirmingDisconnect(false);
  });

  return (
    <section
      id="calendar-connection"
      aria-label={t("connect.connectionLabel")}
      className={
        compact && status.connected
          ? undefined
          : "w-full rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10 md:px-5"
      }
    >
      <ConnectCallbackNotice />
      {!status.oauthConfigured ? (
        <NotConfiguredRow />
      ) : status.connected ? (
        <ConnectedRow
          status={status}
          disconnect={disconnect}
          confirming={confirmingDisconnect}
          compact={compact}
          onDialogOpenChange={(open) => {
            if (disconnect.isPending) return;
            if (open) disconnect.reset();
            setConfirmingDisconnect(open);
          }}
        />
      ) : (
        <NotConnectedRow loose={disconnectedLoosely} />
      )}
    </section>
  );
}
