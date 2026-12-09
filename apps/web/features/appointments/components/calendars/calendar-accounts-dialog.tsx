"use client";

import type { CalendarProviderConnection } from "@systemcraft/shared";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@systemcraft/design-system/components";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc/client";
import { ConnectSection } from "../appointments/connect-section";
import { upcomingAppointmentCount } from "./calendar-errors";
import { ProviderMark } from "./provider-mark";

export function CalendarAccountsDialog({
  googleConnected,
  accounts,
  onReconnect,
}: {
  googleConnected: boolean;
  accounts: readonly CalendarProviderConnection[];
  onReconnect: () => void;
}) {
  const t = useTranslations("appointments");
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>
        {t("calendars.accounts")}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pe-8">
          <DialogTitle>{t("calendars.accounts")}</DialogTitle>
          <DialogDescription>{t("calendars.accountsHint")}</DialogDescription>
        </DialogHeader>
        {googleConnected && open ? <ConnectSection /> : null}
        {accounts.length > 0 ? (
          <ul className="divide-y border-y">
            {accounts.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap items-center gap-3 py-3"
              >
                <ProviderMark provider={account.provider} className="size-8" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium wrap-anywhere">
                    {account.label}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {account.needsReconnect
                      ? t("calendars.needsReconnect")
                      : t(`calendars.provider.${account.provider}`)}
                  </p>
                </div>
                {account.needsReconnect ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setOpen(false);
                      onReconnect();
                    }}
                  >
                    {t("calendars.reconnectAccount")}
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
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
