"use client";
import { useTranslations } from "next-intl";

import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Progress,
  ProgressLabel,
} from "@systemcraft/design-system/components";
import {
  existingKeyIndex,
  companyNameIndex,
  planImport,
  type ImportConfig,
} from "@/features/crm/import/lib/fields";
import {
  loadImportExisting,
  recordsForMatching,
} from "@/features/crm/import/lib/runner";
import type { ParsedFile } from "../types";

/**
 * The verify screen: the run's expected outcome from a dry plan against a
 * fresh snapshot of the workspace, then the run button with progress.
 */
export function VerifyStep({
  config,
  file,
  onBack,
  onRun,
  running,
  progress,
  runError,
}: {
  config: ImportConfig;
  file: ParsedFile;
  onBack: () => void;
  onRun: () => void;
  running: boolean;
  progress: { done: number; total: number } | null;
  runError: string | null;
}) {
  const t = useTranslations("crm");
  const {
    data: existing,
    isPending,
    error: loadError,
  } = useQuery({
    queryKey: ["crm-import-existing", config.object],
    queryFn: () => loadImportExisting(config.object),
  });

  const plan = existing
    ? planImport(config, file.rows, {
        keys: existingKeyIndex(
          config.object,
          recordsForMatching(config.object, existing),
        ),
        companyIds: companyNameIndex(existing.companies),
      })
    : null;
  const percent =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          disabled={running}
        >
          {t("back")}
        </Button>
      </div>

      {loadError ? (
        <p className="text-sm text-destructive">
          {t("couldnTLoadYourExistingRecordsTryAgain")}
        </p>
      ) : null}

      {plan ? (
        <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <p className="text-sm font-medium">
            {plan.totalRows} rows in the file
          </p>
          <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <li>{plan.toCreate} to create</li>
            <li>{plan.toUpdate} to update</li>
            <li>{plan.toSkip} skipped (no match)</li>
            <li>{plan.toFail} invalid</li>
          </ul>
          {plan.errors.length > 0 ? (
            <div className="flex flex-col gap-1">
              {plan.errors.slice(0, 5).map((error) => (
                <p key={error.row} className="text-[13px] text-destructive">
                  Row {error.row}: {error.message}
                </p>
              ))}
              {plan.errors.length > 5 ? (
                <p className="text-[13px] text-muted-foreground">
                  {plan.errors.length - 5} more invalid rows.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : isPending ? (
        <p className="text-sm text-muted-foreground">
          {t("checkingYourRecords")}
        </p>
      ) : null}

      {running && progress ? (
        <Progress
          aria-label={t("importProgress")}
          value={percent}
          className="flex-col"
        >
          <div className="flex w-full items-center justify-between">
            <ProgressLabel>{t("runningImport")}</ProgressLabel>
            <span className="text-sm text-muted-foreground">
              Row {progress.done} of {progress.total}
            </span>
          </div>
        </Progress>
      ) : runError ? (
        <p className="text-sm text-destructive">{runError}</p>
      ) : null}

      <div>
        <Button
          type="button"
          onClick={onRun}
          disabled={
            !plan ||
            running ||
            (plan !== null && plan.toCreate + plan.toUpdate === 0)
          }
        >
          {t("runImport")}
        </Button>
      </div>
    </div>
  );
}
