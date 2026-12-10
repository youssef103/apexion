"use client";

import type { Mailbox } from "@systemcraft/shared";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { InboxIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { AddMailboxDialog, type ReconnectTarget } from "./add-mailbox-dialog";
import {
  MailboxProviderMark,
  isOAuthMailbox,
  MailboxStatusBadge,
  OAUTH_START,
} from "./mailbox-parts";
import { MailboxSettingsDialog } from "./mailbox-settings-dialog";

function MailboxRow({
  mailbox,
  onReconnect,
}: {
  mailbox: Mailbox;
  onReconnect: (target: ReconnectTarget) => void;
}) {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.mailboxes.key() });

  const makeDefault = useMutation({
    mutationFn: () => client.mailboxes.setDefault({ mailboxId: mailbox.id }),
    onSuccess: refresh,
    onError: () => toast.error(t("mailboxes.saveFailed")),
  });
  const disconnected = mailbox.status === "disconnected";
  const removeOrDisconnect = useMutation({
    mutationFn: async () => {
      if (disconnected) {
        await client.mailboxes.remove({ mailboxId: mailbox.id });
      } else {
        await client.mailboxes.disconnect({ mailboxId: mailbox.id });
      }
    },
    onSuccess: async () => {
      setConfirmOpen(false);
      await refresh();
      toast.success(t(disconnected ? "mailboxes.removedToast" : "mailboxes.disconnectedToast"));
    },
    onError: () => toast.error(t("mailboxes.saveFailed")),
  });

  const connected = mailbox.status === "connected";
  const reconnectButton =
    mailbox.status === "connected" ? null : isOAuthMailbox(mailbox.provider) ? (
      <Button
        size="sm"
        nativeButton={false}
        render={<a href={OAUTH_START[mailbox.provider]} />}
      >
        {t("mailboxes.reconnect")}
      </Button>
    ) : (
      <Button
        size="sm"
        onClick={() =>
          onReconnect({
            provider: mailbox.provider,
            address: mailbox.address,
            displayName: mailbox.displayName,
          })
        }
      >
        {t("mailboxes.reconnect")}
      </Button>
    );

  const usage = t("mailboxes.usage", {
    sent: mailbox.sentLast24h,
    limit: mailbox.dailySendLimit,
  });
  const reading = !mailbox.canReceive
    ? t("mailboxes.sendOnlyShort")
    : mailbox.inboundFolderName
      ? t("mailboxes.readingFolder", { folder: mailbox.inboundFolderName })
      : t("mailboxes.noFolderYet");

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <MailboxProviderMark provider={mailbox.provider} />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">
              {mailbox.displayName
                ? `${mailbox.displayName} <${mailbox.address}>`
                : mailbox.address}
            </span>
            <MailboxStatusBadge mailbox={mailbox} />
            {mailbox.isDefault ? (
              <Badge variant="secondary">{t("mailboxes.default")}</Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {t(`mailboxes.providerName.${mailbox.provider}`)} · {reading}
            {connected && mailbox.canReceive
              ? ` · ${
                  mailbox.agentAutoReply
                    ? t("mailboxes.agentOn")
                    : t("mailboxes.agentOff")
                }`
              : ""}
          </p>
          {connected ? (
            <p className="text-sm text-muted-foreground">{usage}</p>
          ) : null}
          {mailbox.status === "needs_reconnect" && mailbox.statusDetail ? (
            <p role="status" className="text-sm text-destructive">
              {mailbox.statusDetail}
            </p>
          ) : null}
          {mailbox.status === "disconnected" ? (
            <p className="text-sm text-muted-foreground">
              {t("mailboxes.disconnectedNote")}
            </p>
          ) : null}
          {connected && mailbox.webhookUrl ? (
            <p className="text-sm text-muted-foreground">
              {t("mailboxes.resendWebhook")}{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs break-all">
                {mailbox.webhookUrl}
              </code>
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {reconnectButton}
        {connected && !mailbox.isDefault ? (
          <Button
            size="sm"
            variant="outline"
            disabled={makeDefault.isPending}
            onClick={() => makeDefault.mutate()}
          >
            {t("mailboxes.makeDefault")}
          </Button>
        ) : null}
        {!disconnected ? (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSettingsOpen(true)}
            >
              {t("mailboxes.settings")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setConfirmOpen(true)}
            >
              {t("mailboxes.disconnect")}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setConfirmOpen(true)}>
            {t("mailboxes.remove")}
          </Button>
        )}
      </div>

      {settingsOpen ? (
        <MailboxSettingsDialog
          mailbox={mailbox}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      ) : null}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t(disconnected ? "mailboxes.removeTitle" : "mailboxes.disconnectTitle", {
                address: mailbox.address,
              })}
            </DialogTitle>
            <DialogDescription>
              {t(disconnected ? "mailboxes.removeDescription" : "mailboxes.disconnectDescription")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              {t("mailboxes.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={removeOrDisconnect.isPending}
              onClick={() => removeOrDisconnect.mutate()}
            >
              {t(disconnected ? "mailboxes.remove" : "mailboxes.disconnect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/** Settings → Email: the workspace's connected mailboxes. */
export function MailboxesSection() {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.mailboxes.list.queryOptions());
  const [addOpen, setAddOpen] = useState(false);
  const [reconnect, setReconnect] = useState<ReconnectTarget | null>(null);
  const [dialogKey, setDialogKey] = useState(0);

  // Back from Outlook or Google sign-in: say how it went and drop the param.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("mailbox");
    if (!result) return;
    url.searchParams.delete("mailbox");
    window.history.replaceState(null, "", url.toString());
    if (result === "connected") {
      toast.success(t("mailboxes.connectedToast"));
      void queryClient.invalidateQueries({ queryKey: orpc.mailboxes.key() });
    } else {
      toast.error(t("mailboxes.oauthFailed"));
    }
  }, [queryClient, t]);

  const openAdd = (target: ReconnectTarget | null) => {
    setReconnect(target);
    setDialogKey((key) => key + 1);
    setAddOpen(true);
  };
  const needsFolder = data.items.some(
    (mailbox) =>
      mailbox.status === "connected" &&
      mailbox.canReceive &&
      !mailbox.inboundFolderId,
  );

  return (
    <Card className="flex flex-col gap-0 p-0">
      <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-start sm:justify-between @2xl:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold tracking-[-0.01em]">
            {t("mailboxes.title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("mailboxes.description")}
          </p>
        </div>
        <Button size="sm" onClick={() => openAdd(null)} className="shrink-0">
          <PlusIcon aria-hidden />
          {t("mailboxes.add")}
        </Button>
      </div>
      {needsFolder ? (
        <p
          role="status"
          className="mx-4 mt-4 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-warning-text"
        >
          {t("mailboxes.pickFolderHint")}
        </p>
      ) : null}
      {data.items.length === 0 ? (
        <Empty className="py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("mailboxes.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t("mailboxes.emptyDescription")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y">
          {data.items.map((mailbox) => (
            <MailboxRow
              key={mailbox.id}
              mailbox={mailbox}
              onReconnect={(target) => openAdd(target)}
            />
          ))}
        </ul>
      )}
      <AddMailboxDialog
        key={dialogKey}
        open={addOpen}
        onOpenChange={setAddOpen}
        outlookConfigured={data.outlookConfigured}
        googleConfigured={data.googleConfigured}
        yahooConfigured={data.yahooConfigured}
        reconnect={reconnect}
      />
    </Card>
  );
}
