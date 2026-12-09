"use client";

import type { Mailbox } from "@systemcraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

const NO_FOLDER = "__none__";

export function MailboxSettingsDialog({
  mailbox,
  open,
  onOpenChange,
}: {
  mailbox: Mailbox;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const ids = { name: useId(), limit: useId(), share: useId(), agent: useId() };
  const [displayName, setDisplayName] = useState(mailbox.displayName ?? "");
  const [folderId, setFolderId] = useState(
    mailbox.inboundFolderId ?? NO_FOLDER,
  );
  const [agent, setAgent] = useState(mailbox.agentAutoReply);
  const [limit, setLimit] = useState(String(mailbox.dailySendLimit));
  const [share, setShare] = useState(String(mailbox.campaignSharePercent));
  const [error, setError] = useState<string | null>(null);

  const readsFolders =
    mailbox.canReceive &&
    mailbox.provider !== "resend" &&
    mailbox.status === "connected";
  const folders = useQuery({
    ...orpc.mailboxes.folders.queryOptions({
      input: { mailboxId: mailbox.id },
    }),
    enabled: open && readsFolders,
    staleTime: 60_000,
  });

  const save = useMutation({
    mutationFn: async () => {
      const dailySendLimit = Number.parseInt(limit, 10);
      const campaignSharePercent = Number.parseInt(share, 10);
      if (
        !Number.isFinite(dailySendLimit) ||
        dailySendLimit < 1 ||
        dailySendLimit > mailbox.maxDailySendLimit
      ) {
        throw new Error(
          t("mailboxes.limitInvalid", { max: mailbox.maxDailySendLimit }),
        );
      }
      if (
        !Number.isFinite(campaignSharePercent) ||
        campaignSharePercent < 0 ||
        campaignSharePercent > 95
      ) {
        throw new Error(t("mailboxes.shareInvalid"));
      }
      const folder =
        folderId === NO_FOLDER
          ? null
          : (folders.data?.find((entry) => entry.id === folderId) ??
            (folderId === mailbox.inboundFolderId
              ? { id: folderId, name: mailbox.inboundFolderName ?? folderId }
              : null));
      return client.mailboxes.update({
        mailboxId: mailbox.id,
        displayName: displayName.trim() || null,
        ...(mailbox.canReceive && mailbox.provider !== "resend"
          ? { inboundFolder: folder }
          : {}),
        agentAutoReply: agent,
        dailySendLimit,
        campaignSharePercent,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: orpc.mailboxes.key() });
      toast.success(t("mailboxes.savedToast"));
      onOpenChange(false);
    },
    onError: (failure) =>
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : t("mailboxes.saveFailed"),
      ),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    save.mutate();
  }

  const folderItems = [
    { value: NO_FOLDER, label: t("mailboxes.folderNone") },
    ...(folders.data ?? []).map((folder) => ({
      value: folder.id,
      label: folder.name,
    })),
  ];
  if (
    mailbox.inboundFolderId &&
    !folderItems.some((item) => item.value === mailbox.inboundFolderId)
  ) {
    folderItems.push({
      value: mailbox.inboundFolderId,
      label: mailbox.inboundFolderName ?? mailbox.inboundFolderId,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("mailboxes.settingsTitle")}</DialogTitle>
          <DialogDescription>{mailbox.address}</DialogDescription>
        </DialogHeader>
        <form
          id="mailbox-settings-form"
          onSubmit={submit}
          className="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor={ids.name}>
              {t("mailboxes.senderName")}
            </FieldLabel>
            <Input
              id={ids.name}
              value={displayName}
              maxLength={120}
              onChange={(event) => setDisplayName(event.target.value)}
            />
            <FieldDescription>
              {t("mailboxes.senderNameDescription")}
            </FieldDescription>
          </Field>

          {mailbox.canReceive ? (
            <Field>
              <FieldLabel>{t("mailboxes.inboundFolder")}</FieldLabel>
              {mailbox.provider === "resend" ? (
                <p className="text-sm">{t("mailboxes.resendInbound")}</p>
              ) : folders.isPending && readsFolders ? (
                <Skeleton className="h-9 w-full" />
              ) : (
                <Select
                  value={folderId}
                  items={folderItems}
                  onValueChange={(next) => next && setFolderId(next)}
                  disabled={!readsFolders}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {folderItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <FieldDescription>
                {t("mailboxes.inboundFolderDescription")}
              </FieldDescription>
              {folders.isError ? (
                <FieldError>{t("mailboxes.foldersFailed")}</FieldError>
              ) : null}
            </Field>
          ) : (
            <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              {t("mailboxes.sendOnly")}
            </p>
          )}

          {mailbox.canReceive ? (
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <label htmlFor={ids.agent} className="text-sm font-medium">
                  {t("mailboxes.agentReplies")}
                </label>
                <p className="text-sm text-muted-foreground">
                  {t("mailboxes.agentRepliesDescription")}
                </p>
              </div>
              <Switch
                id={ids.agent}
                checked={agent}
                onCheckedChange={setAgent}
              />
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={ids.limit}>
                {t("mailboxes.dailyLimit")}
              </FieldLabel>
              <Input
                id={ids.limit}
                inputMode="numeric"
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
              />
              <FieldDescription>
                {t("mailboxes.dailyLimitDescription", {
                  max: mailbox.maxDailySendLimit,
                })}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.share}>
                {t("mailboxes.campaignShare")}
              </FieldLabel>
              <Input
                id={ids.share}
                inputMode="numeric"
                value={share}
                onChange={(event) => setShare(event.target.value)}
              />
              <FieldDescription>
                {t("mailboxes.campaignShareDescription")}
              </FieldDescription>
            </Field>
          </div>
          {error ? (
            <FieldError role="alert" className="break-words">
              {error}
            </FieldError>
          ) : null}
        </form>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            {t("mailboxes.cancel")}
          </Button>
          <Button
            type="submit"
            form="mailbox-settings-form"
            disabled={save.isPending}
          >
            {t("mailboxes.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
