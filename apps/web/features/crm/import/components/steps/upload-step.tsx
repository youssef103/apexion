"use client";
import { useTranslations } from "next-intl";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { CloudUploadIcon, FileTextIcon } from "lucide-react";
import type { CrmImportMode, CrmImportObject } from "@systemcraft/shared";
import {
  buildSampleCsv,
  CRM_IMPORT_ROWS_MAX,
} from "@/features/crm/import/lib/csv";
import { cn } from "@/lib/utils";
import type { ParsedFile } from "../types";

const MODE_OPTIONS = (
  t: (key: string) => string,
): readonly {
  value: CrmImportMode;
  label: string;
  description: string;
}[] => [
  {
    value: "create",
    label: t("create"),
    description: t("addEveryRowAsANewRecord"),
  },
  {
    value: "create_update",
    label: t("createAndUpdate"),
    description: t("updateRowsThatAlreadyExistAndAddTheRest"),
  },
  {
    value: "update",
    label: "Update",
    description: "Only change existing records; unmatched rows are skipped.",
  },
];

const MATCH_LABELS = (
  t: (key: string) => string,
): Record<CrmImportObject, string> => ({
  contact: t("rowsMatchExistingContactsByEmail"),
  company: t("rowsMatchExistingCompaniesByName"),
  opportunity: t("rowsMatchExistingOpportunitiesByTitle"),
});

/** The upload screen: choose a file, see its shape, pick the mode. */
export function UploadStep({
  object,
  file,
  error,
  parsing,
  mode,
  onFile,
  onModeChange,
  onBack,
  onContinue,
}: {
  object: CrmImportObject;
  file: ParsedFile | null;
  error: string | null;
  parsing: boolean;
  mode: CrmImportMode;
  onFile: (file: File) => void;
  onModeChange: (mode: CrmImportMode) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const t = useTranslations("crm");
  const [dragging, setDragging] = useState(false);
  const sampleHref = useMemo(
    () =>
      URL.createObjectURL(
        new Blob([buildSampleCsv(object)], { type: "text/csv" }),
      ),
    [object],
  );
  useEffect(() => () => URL.revokeObjectURL(sampleHref), [sampleHref]);

  const overCap = file !== null && file.rows.length > CRM_IMPORT_ROWS_MAX;
  const canContinue =
    file !== null && file.rows.length > 0 && !overCap && !parsing;
  const modeDescription =
    MODE_OPTIONS(t).find((option) => option.value === mode)?.description ?? "";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          {t("back")}
        </Button>
      </div>
      <label
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center transition-colors duration-150 outline-none focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50",
          dragging && "bg-muted/50 ring-2 ring-ring",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const dropped = event.dataTransfer.files[0];
          if (dropped) onFile(dropped);
        }}
      >
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (chosen) onFile(chosen);
          }}
        />
        <CloudUploadIcon className="size-6 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">
          {t("chooseACsvFileOrDropItHere")}
        </span>
        <span className="text-[13px] text-muted-foreground">
          Up to 30 MB and {CRM_IMPORT_ROWS_MAX} rows per run
        </span>
      </label>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {parsing ? (
        <p className="text-sm text-muted-foreground">{t("readingTheFile")}</p>
      ) : file ? (
        <div className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
          <FileTextIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-[13px] text-muted-foreground">
              {file.rows.length} rows, {file.headers.length} columns
            </p>
          </div>
        </div>
      ) : null}

      {overCap ? (
        <p className="text-sm text-destructive">
          This file has {file?.rows.length} rows. Import up to{" "}
          {CRM_IMPORT_ROWS_MAX} rows per run, or split the file.
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{t("mode")}</p>
        <Select
          value={mode}
          onValueChange={(value) => {
            if (value === null) return;
            onModeChange(value as CrmImportMode);
          }}
        >
          <SelectTrigger aria-label={t("importMode")} className="w-64">
            <SelectValue>
              {(value) =>
                MODE_OPTIONS(t).find((option) => option.value === value)
                  ?.label ?? String(value ?? "")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MODE_OPTIONS(t).map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[13px] text-muted-foreground">{modeDescription}</p>
        <p className="text-[13px] text-muted-foreground">
          {MATCH_LABELS(t)[object]}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" onClick={onContinue} disabled={!canContinue}>
          {t("continue")}
        </Button>
        <Button
          type="button"
          variant="link"
          size="sm"
          render={
            <a
              href={sampleHref}
              download={`systemcraft-${object}-sample.csv`}
            />
          }
        >
          {t("downloadASampleFile")}
        </Button>
      </div>
    </div>
  );
}
