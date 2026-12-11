"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { RichTextField } from "@/components/ui/rich-text/rich-text-field";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";

export function ReportSummaryDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onSave: (summary: string) => Promise<void>;
}) {
  const t = useTranslations("reports");
  const [summary, setSummary] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setSummary(value);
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
          <DialogTitle>{t("builder.reportSummary")}</DialogTitle>
          <DialogDescription>
            {t("dialog.summaryDescription")}
          </DialogDescription>
        </DialogHeader>
        <RichTextField
          ai="note"
          label={t("dialog.summary")}
          value={summary}
          onChange={setSummary}
          placeholder={t("dialog.summaryPlaceholder")}
          minHeight="8rem"
        />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onSave(summary);
                onOpenChange(false);
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : t("dialog.failedSummary"),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t("common.saving") : t("dialog.saveSummary")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
