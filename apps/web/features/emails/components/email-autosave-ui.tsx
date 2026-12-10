"use client";

import { useFormatter, useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@systemcraft/design-system/components";
import type {
  MarketingEmailCampaign,
  MarketingEmailTemplate,
  MarketingEmailVersion,
} from "@systemcraft/shared";
import { CircleAlertIcon, HistoryIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { EmailPreview } from "./email-preview";
import { ErrorNote, useReadableError } from "./emails-shared";
import type { EmailAutosaveState } from "./use-email-autosave";

/** "Saved · 12:04" chip; announced politely to screen readers. */
export function AutosaveStatus({
  state,
  savedAt,
}: {
  state: EmailAutosaveState;
  savedAt: Date | null;
}) {
  const t = useTranslations("marketing");
  const format = useFormatter();
  const label =
    state === "saving"
      ? t("emails.autosave.saving")
      : state === "pending"
        ? t("emails.autosave.pending")
        : state === "error"
          ? t("emails.autosave.failed")
          : state === "conflict"
            ? t("emails.autosave.conflictShort")
            : savedAt
              ? t("emails.autosave.savedAt", {
                  time: format.dateTime(savedAt, { timeStyle: "short" }),
                })
              : t("emails.autosave.on");
  return (
    <span
      aria-live="polite"
      className={
        state === "error" || state === "conflict"
          ? "text-xs text-destructive"
          : "text-xs text-muted-foreground"
      }
    >
      {label}
    </span>
  );
}

/** Non-blocking banner shown when the record changed elsewhere. */
export function AutosaveConflictBanner({
  onReload,
  onKeepMine,
  busy,
}: {
  onReload: () => void;
  onKeepMine: () => void;
  busy?: boolean;
}) {
  const t = useTranslations("marketing");
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
    >
      <span className="flex items-center gap-2">
        <CircleAlertIcon className="size-4 shrink-0" aria-hidden />
        {t("emails.autosave.conflict")}
      </span>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={onReload}>
          {t("emails.autosave.reload")}
        </Button>
        <Button size="sm" disabled={busy} onClick={onKeepMine}>
          {t("emails.autosave.keepMine")}
        </Button>
      </span>
    </div>
  );
}

type HistoryTarget =
  | { kind: "campaign"; id: string }
  | { kind: "template"; id: string };

type RestoredRecord<K extends HistoryTarget["kind"]> = K extends "campaign"
  ? MarketingEmailCampaign
  : MarketingEmailTemplate;

export function VersionHistoryButton(props: { onClick: () => void; disabled?: boolean }) {
  const t = useTranslations("marketing");
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <HistoryIcon className="size-4" /> {t("emails.versions.open")}
    </Button>
  );
}

/** Lists saved versions (newest first) with a preview and Restore. */
export function EmailVersionHistoryDialog<K extends HistoryTarget["kind"]>({
  target,
  open,
  onOpenChange,
  beforeRestore,
  onRestored,
}: {
  target: { kind: K; id: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Flushes pending edits so they are kept as a version before restoring. */
  beforeRestore?: () => Promise<unknown>;
  onRestored: (record: RestoredRecord<K>) => void;
}) {
  const t = useTranslations("marketing");
  const format = useFormatter();
  const readableError = useReadableError();
  const [selected, setSelected] = useState<string | null>(null);
  const enabled = open && target !== null;
  const campaignVersions = useQuery({
    ...orpc.marketing.emails.campaigns.listVersions.queryOptions({
      input: { id: target?.id ?? "" },
    }),
    enabled: enabled && target?.kind === "campaign",
  });
  const templateVersions = useQuery({
    ...orpc.marketing.emails.templates.listVersions.queryOptions({
      input: { id: target?.id ?? "" },
    }),
    enabled: enabled && target?.kind === "template",
  });
  const query = target?.kind === "template" ? templateVersions : campaignVersions;
  const versions: MarketingEmailVersion[] = query.data ?? [];
  const current = versions.find((v) => v.id === selected) ?? versions[0] ?? null;

  const restore = useMutation({
    mutationFn: async (versionId: string) => {
      if (!target) throw new Error("No target");
      await beforeRestore?.();
      if (target.kind === "campaign") {
        const [err, data] = await safe(
          client.marketing.emails.campaigns.restoreVersion({ id: target.id, versionId }),
        );
        if (err) throw err;
        return data as RestoredRecord<K>;
      }
      const [err, data] = await safe(
        client.marketing.emails.templates.restoreVersion({ id: target.id, versionId }),
      );
      if (err) throw err;
      return data as RestoredRecord<K>;
    },
    onSuccess: async (record) => {
      await query.refetch();
      onRestored(record);
      toast.success(t("emails.versions.restored"));
      onOpenChange(false);
    },
  });

  const sourceLabel = (source: MarketingEmailVersion["source"]) =>
    source === "manual"
      ? t("emails.versions.sourceManual")
      : source === "restore"
        ? t("emails.versions.sourceRestore")
        : t("emails.versions.sourceAutosave");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("emails.versions.title")}</DialogTitle>
          <DialogDescription>{t("emails.versions.description")}</DialogDescription>
        </DialogHeader>
        {restore.error ? <ErrorNote message={readableError(restore.error)} /> : null}
        {query.isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : query.isError ? (
          <ErrorNote message={readableError(query.error)} />
        ) : versions.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            {t("emails.versions.empty")}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
            <ul className="flex max-h-[60dvh] flex-col gap-1 overflow-y-auto" aria-label={t("emails.versions.listLabel")}>
              {versions.map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    aria-pressed={current?.id === version.id}
                    onClick={() => setSelected(version.id)}
                    className="flex w-full flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-muted"
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="font-medium">
                        {t("emails.versions.number", { number: version.number })}
                      </span>
                      <Badge variant="outline">{sourceLabel(version.source)}</Badge>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {format.dateTime(new Date(version.createdAt), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current ? (
              <div className="flex min-w-0 flex-col gap-2">
                <p className="text-sm">
                  <span className="text-muted-foreground">{t("emails.subjectLine")}: </span>
                  {current.subject}
                </p>
                {current.html.trim() ? (
                  <EmailPreview html={current.html} />
                ) : (
                  <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs whitespace-pre-wrap">
                    {current.text ?? ""}
                  </pre>
                )}
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!current || restore.isPending}
            onClick={() => current && restore.mutate(current.id)}
          >
            <RotateCcwIcon className="size-4" />
            {current
              ? t("emails.versions.restoreNumber", { number: current.number })
              : t("emails.versions.restore")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
