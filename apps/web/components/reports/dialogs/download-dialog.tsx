"use client";

import { useTranslations } from "next-intl";

import { InfoIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";

const FORMATS = [
  { value: "pdf", label: "PDF" },
  { value: "csv", label: "CSV" },
] as const;

type DownloadFormat = (typeof FORMATS)[number]["value"];

export function DownloadDialog({
  open,
  onOpenChange,
  reportId,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportId: string;
  onSave: () => Promise<void>;
}) {
  const t = useTranslations("reports");
  const [format, setFormat] = useState<DownloadFormat>("pdf");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const stored = window.localStorage.getItem(
        `reports.download.${reportId}`,
      );
      if (stored === "pdf" || stored === "csv") setFormat(stored);
      setError(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dialog.downloadTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialog.downloadDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="downloaddialog-format">
              {t("common.format")}
            </FieldLabel>
            <Select
              value={format}
              items={FORMATS.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
              onValueChange={(next) =>
                setFormat(next === "csv" ? "csv" : "pdf")
              }
            >
              <SelectTrigger id="downloaddialog-format" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FORMATS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            {t("dialog.downloadNote")}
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
              setBusy(true);
              setError(null);
              try {
                window.localStorage.setItem(
                  `reports.download.${reportId}`,
                  format,
                );
                await onSave();
                onOpenChange(false);
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : t("dialog.failedDownloadSettings"),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t("common.saving") : t("dialog.saveSettings")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
