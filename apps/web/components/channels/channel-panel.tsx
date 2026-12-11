"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChannelAccount } from "@systemcraft/shared";
import { AlertTriangleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { ConnectForm } from "./connect-form";
import { ConnectedChannel } from "./connected-channel";
import { EmailChannel } from "./email-channel";
import { SetupSteps } from "./setup-steps";
import { StatusDot } from "./status-dot";
import { needsAction, type ChannelState } from "./channel-state";
import { useChannelErrorText } from "./use-channel-error-text";

/** The selected channel: its state up top, then setup steps or its connection details. */
export function ChannelPanel({ state }: { state: ChannelState }) {
  const { channel, account } = state;
  const t = useTranslations("channels");
  const errorText = useChannelErrorText();
  const queryClient = useQueryClient();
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

  return (
    <section
      aria-labelledby={`channel-${channel}-title`}
      className="flex flex-col gap-6 rounded-xl bg-card p-5 ring-1 ring-foreground/10 lg:p-6"
    >
      <header className="flex items-start gap-3">
        <span aria-hidden className="mt-1 text-muted-foreground [&_svg]:size-5">
          <ProviderLogo provider={channel} size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id={`channel-${channel}-title`}
              className="text-lg font-semibold tracking-[-0.02em]"
            >
              {title}
            </h2>
            <StatusDot status={state.status} showLabel />
          </div>
          <p className="max-w-[60ch] text-sm text-muted-foreground">
            {t(`${channel}.description`)}
          </p>
        </div>
      </header>
      {attention || (needsAction(state.status) && channel === "email") ? (
        <div
          role="status"
          className="flex gap-2.5 rounded-lg bg-warning/10 p-3 text-sm text-warning-text"
        >
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{attention ?? t("email.needsReconnect")}</p>
        </div>
      ) : null}
      {channel === "email" ? (
        <EmailChannel state={state} />
      ) : account ? (
        <div className="@container divide-y overflow-hidden rounded-xl ring-1 ring-foreground/10">
          <ConnectedChannel
            channel={channel}
            account={account}
            togglePending={toggle.isPending}
            onToggle={(enabled) => toggle.mutate(enabled)}
            onDisconnected={() => {
              setWarning(null);
              void refresh();
            }}
          />
        </div>
      ) : (
        <SetupSteps
          channel={channel}
          current={2}
          content={
            <div className="@container">
              <ConnectForm channel={channel} onConnected={onConnected} />
            </div>
          }
          after={
            channel === "telegram" ? null : (
              <p className="mt-2 text-[13px]/snug text-muted-foreground">
                {t("afterConnect")}
              </p>
            )
          }
        />
      )}
    </section>
  );
}
