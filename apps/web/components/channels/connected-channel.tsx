"use client";

import { useMutation } from "@tanstack/react-query";
import type { ChannelAccount } from "@systemcraft/shared";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  Switch,
} from "@systemcraft/design-system/components";
import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { SettingsRow } from "@/components/dashboard/settings-section";
import { client } from "@/lib/orpc/client";
import type { Channel } from "./channel-meta";
import { useChannelErrorText } from "./use-channel-error-text";
import { WebhookField } from "./webhook-field";

export function ConnectedChannel({
  channel,
  account,
  togglePending,
  onToggle,
  onDisconnected,
}: {
  channel: Channel;
  account: ChannelAccount;
  togglePending: boolean;
  onToggle: (enabled: boolean) => void;
  onDisconnected: () => void;
}) {
  const t = useTranslations("channels");
  const errorText = useChannelErrorText();
  const [confirming, setConfirming] = useState(false);
  const title = t(`${channel}.title`);
  const webhookHelp = t.has(`${channel}.step3Body`)
    ? t(`${channel}.step3Body`)
    : t("webhookUrlHelp");
  const verifyNote =
    channel === "whatsapp" || channel === "messenger"
      ? t("verifyTokenNote")
      : null;

  const removal = useMutation({
    mutationFn: () => client.channels.disconnect({ channel }),
    onSuccess: () => {
      setConfirming(false);
      toast.success(t("disconnectedToast", { name: title }));
      onDisconnected();
    },
  });

  return (
    <>
      <SettingsRow label={t("receiving")} description={t("receivingHelp")}>
        <div className="flex justify-end">
          <Switch
            checked={account.enabled}
            onCheckedChange={onToggle}
            disabled={togglePending}
            aria-label={t("enabledLabel", { name: title })}
          />
        </div>
      </SettingsRow>
      <SettingsRow label={t(`${channel}.accountLabel`)}>
        <p className="min-w-0 truncate text-sm" title={account.identifier}>
          {account.identifier}
        </p>
      </SettingsRow>
      <SettingsRow label={t("webhookUrl")} description={webhookHelp}>
        <div className="flex flex-col gap-2">
          <WebhookField url={account.webhookUrl} />
          {verifyNote ? (
            <p className="text-[13px]/snug text-muted-foreground">
              {verifyNote}
            </p>
          ) : null}
        </div>
      </SettingsRow>
      <div className="flex justify-end p-3 @2xl:px-5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
          disabled={removal.isPending}
          onClick={() => setConfirming(true)}
        >
          {t("disconnectAction", { name: title })}
        </Button>
      </div>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (removal.isPending) return;
          if (open) removal.reset();
          setConfirming(open);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {t("disconnectTitle", { name: title })}
            </DialogTitle>
            <DialogDescription>
              {t("disconnectDescription", { name: title })}
            </DialogDescription>
          </DialogHeader>
          {removal.isError ? (
            <FieldError role="alert">
              {errorText(removal.error, channel, "disconnectFailed")}
            </FieldError>
          ) : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={removal.isPending}
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={removal.isPending}
              onClick={() => removal.mutate()}
            >
              {removal.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              {t("disconnect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
