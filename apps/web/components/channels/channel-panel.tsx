"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChannelAccount } from "@systemcraft/shared";
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@systemcraft/design-system/components";
import { AlertTriangleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { CHANNEL_ICONS, type Channel } from "./channel-meta";
import { ConnectForm } from "./connect-form";
import { ConnectedChannel } from "./connected-channel";
import { useChannelErrorText } from "./use-channel-error-text";

/** One channel: its state in the header, its form or details in the panel. */
export function ChannelPanel({
  channel,
  account,
}: {
  channel: Channel;
  account?: ChannelAccount;
}) {
  const t = useTranslations("channels");
  const errorText = useChannelErrorText();
  const queryClient = useQueryClient();
  const Icon = CHANNEL_ICONS[channel];
  const title = t(`${channel}.title`);
  // Telegram's webhook registration failure is returned once, from `connect`.
  const [warning, setWarning] = useState<string | null>(null);
  const attention = warning ?? account?.warning ?? null;

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.channels.list.queryKey() });

  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      client.channels.setEnabled({ channel, enabled }),
    onSuccess: refresh,
    onError: (cause) => {
      toast.error(errorText(cause, channel, "toggleFailed"));
    },
  });

  function onConnected(connected: ChannelAccount) {
    setWarning(connected.warning ?? null);
    void refresh();
    if (!connected.warning) {
      toast.success(t("connectedToast", { name: title }));
    }
  }

  function onDisconnected() {
    setWarning(null);
    void refresh();
  }

  return (
    <AccordionItem
      value={channel}
      className="rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <AccordionTrigger
        headingLevel={2}
        className="items-center gap-3 px-4 py-3.5 hover:no-underline"
      >
        <span aria-hidden className="text-muted-foreground [&_svg]:size-[18px]">
          <Icon />
        </span>
        <span className="flex-1 text-base font-semibold tracking-[-0.01em]">
          {title}
        </span>
        {account ? (
          <span
            className={cn(
              "flex items-center gap-1.5 text-xs font-medium",
              attention ? "text-warning-text" : "text-muted-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                attention
                  ? "bg-warning"
                  : account.enabled
                    ? "bg-emerald-600 dark:bg-emerald-400"
                    : "bg-muted-foreground/40",
              )}
            />
            {attention
              ? t("needsAttention")
              : account.enabled
                ? t("active")
                : t("paused")}
          </span>
        ) : null}
      </AccordionTrigger>
      <AccordionContent className="pb-0">
        <p className="max-w-[65ch] px-4 pb-3 text-sm text-muted-foreground">
          {t(`${channel}.description`)}
        </p>
        {attention ? (
          <div
            role="status"
            className="mx-4 mb-3 flex gap-2.5 rounded-lg bg-warning/10 p-3 text-sm text-warning-text"
          >
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>{attention}</p>
          </div>
        ) : null}
        <div className="@container divide-y border-t border-foreground/10">
          {account ? (
            <ConnectedChannel
              channel={channel}
              account={account}
              togglePending={toggle.isPending}
              onToggle={(enabled) => toggle.mutate(enabled)}
              onDisconnected={onDisconnected}
            />
          ) : (
            <ConnectForm channel={channel} onConnected={onConnected} />
          )}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
