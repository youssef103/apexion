"use client";

import { useTranslations } from "next-intl";

import { InfoIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { ScheduleConfig } from "@systemcraft/shared";

const getFrequencies = (t: (key: string) => string) =>
  [
    { value: "not_scheduled", label: t("common.notScheduled") },
    { value: "daily", label: t("common.daily") },
    { value: "weekly", label: t("common.weekly") },
    { value: "monthly", label: t("common.monthly") },
  ] as const;

export function SendScheduleDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: ScheduleConfig;
  onSave: (schedule: ScheduleConfig) => Promise<void>;
}) {
  const t = useTranslations("reports");
  const FREQUENCIES = getFrequencies(t);
  const [draft, setDraft] = useState(value);
  const [recipients, setRecipients] = useState(value.recipients.join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setDraft(value);
    setRecipients(value.recipients.join(", "));
    setError(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialog.scheduleTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialog.scheduleDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>{t("common.frequency")}</FieldLabel>
            <Select
              value={draft.frequency}
              items={FREQUENCIES.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
              onValueChange={(next) =>
                setDraft((current) => ({
                  ...current,
                  frequency: FREQUENCIES.some((item) => item.value === next)
                    ? (next as ScheduleConfig["frequency"])
                    : "not_scheduled",
                }))
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FREQUENCIES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="report-recipients">
              {t("common.recipients")}
            </FieldLabel>
            <Input
              id="report-recipients"
              value={recipients}
              placeholder={t("dialog.recipientsPlaceholder")}
              onChange={(event) => setRecipients(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="report-schedule-time">
              {t("dialog.sendTime")}
            </FieldLabel>
            <Input
              id="report-schedule-time"
              type="time"
              value={draft.time ?? ""}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  time: event.target.value || undefined,
                }))
              }
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.enabled}
              onCheckedChange={(checked) =>
                setDraft((current) => ({ ...current, enabled: !!checked }))
              }
            />
            {t("dialog.keepSchedule")}
          </label>
          <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            {t("dialog.scheduleNote")}
          </p>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              const list = recipients
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean);
              if (list.some((email) => !email.includes("@"))) {
                setError(t("dialog.emailError"));
                return;
              }
              setBusy(true);
              setError(null);
              try {
                await onSave({
                  ...draft,
                  recipients: list,
                  time: draft.time || undefined,
                });
                onOpenChange(false);
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : t("dialog.failedSchedule"),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t("common.saving") : t("dialog.saveSchedule")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
