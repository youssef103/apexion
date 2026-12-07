"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import type {
  CrmImportMode,
  CrmImportObject,
  CrmImportRun,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  parseCsv,
  CRM_IMPORT_FILE_MAX_BYTES,
} from "@/features/crm/import/lib/csv";
import {
  type ImportCompanySource,
  type ImportConfig,
} from "@/features/crm/import/lib/fields";
import {
  loadImportExisting,
  runImport,
} from "@/features/crm/import/lib/runner";
import { crmErrorMessage } from "@/features/crm/shared";
import { ImportHistory } from "./import-history";
import { DoneStep } from "./steps/done-step";
import { MapStep } from "./steps/map-step";
import { StartStep } from "./steps/start-step";
import { UploadStep } from "./steps/upload-step";
import { VerifyStep } from "./steps/verify-step";
import type { ParsedFile } from "./types";

type WizardStep = "start" | "upload" | "map" | "verify" | "done";

/**
 * The import wizard: one route, one state machine. The run row only exists
 * from "Run import" onward, so an abandoned wizard leaves nothing behind.
 */
export function ImportWizard() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [step, setStep] = useState<WizardStep>("start");
  const [object, setObject] = useState<CrmImportObject>("contact");
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [mode, setMode] = useState<CrmImportMode>("create");
  const [mappings, setMappings] = useState<Record<string, number>>({});
  const [companySource, setCompanySource] =
    useState<ImportCompanySource | null>(null);
  const [defaultStageId, setDefaultStageId] = useState<string | null>(null);
  const [result, setResult] = useState<CrmImportRun | null>(null);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const run = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(t("chooseAFileFirst"));
      const existing = await loadImportExisting(object);
      return runImport(
        {
          object,
          mode,
          fileName: file.name,
          mappings,
          companySource,
          defaultStageId,
        },
        file.rows,
        existing,
        { onProgress: (done, total) => setProgress({ done, total }) },
      );
    },
    onSuccess: (completed) => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listImportRuns.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContacts.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listCompanies.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      setResult(completed);
      setProgress(null);
      setStep("done");
    },
    onError: () => setProgress(null),
  });

  async function handleFile(chosen: File) {
    setFileError(null);
    if (chosen.size > CRM_IMPORT_FILE_MAX_BYTES) {
      setFile(null);
      setFileError(t("keepTheFileUnder30Mb"));
      return;
    }
    setParsing(true);
    try {
      const text = await chosen.text();
      const parsed = parseCsv(text);
      if (parsed.headers.length === 0) {
        setFile(null);
        setFileError(t("thisFileHasNoHeaderRow"));
        return;
      }
      // A different file invalidates the previous mapping.
      setMappings({});
      setCompanySource(null);
      setFile({
        name: chosen.name,
        headers: parsed.headers,
        rows: parsed.rows,
      });
    } catch {
      setFile(null);
      setFileError(t("couldnTReadThisFile"));
    } finally {
      setParsing(false);
    }
  }

  function start(next: CrmImportObject) {
    setObject(next);
    setFile(null);
    setFileError(null);
    setMode("create");
    setMappings({});
    setCompanySource(null);
    setDefaultStageId(null);
    setResult(null);
    setProgress(null);
    setStep("upload");
  }

  const config: ImportConfig = {
    object,
    mode,
    mappings,
    companySource,
    defaultStageId,
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">{t("importData")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("bringContactsCompaniesOrOpportunitiesInFromACsvFile")}
        </p>
      </header>
      {step === "start" ? (
        <>
          <StartStep onStart={start} />
          <ImportHistory />
        </>
      ) : (
        <Suspense
          fallback={
            <LoadingRegion label={t("loading")}>
              <SkeletonRows rows={4} />
            </LoadingRegion>
          }
        >
          {step === "upload" ? (
            <UploadStep
              object={object}
              file={file}
              error={fileError}
              parsing={parsing}
              mode={mode}
              onFile={handleFile}
              onModeChange={setMode}
              onBack={() => setStep("start")}
              onContinue={() => setStep("map")}
            />
          ) : step === "map" && file ? (
            <MapStep
              object={object}
              file={file}
              mode={mode}
              mappings={mappings}
              companySource={companySource}
              defaultStageId={defaultStageId}
              onMappingsChange={setMappings}
              onCompanySourceChange={setCompanySource}
              onDefaultStageChange={setDefaultStageId}
              onBack={() => setStep("upload")}
              onContinue={() => setStep("verify")}
            />
          ) : step === "verify" && file ? (
            <VerifyStep
              config={config}
              file={file}
              onBack={() => setStep("map")}
              onRun={() => run.mutate()}
              running={run.isPending}
              progress={progress}
              runError={
                run.error
                  ? crmErrorMessage(run.error, t("theImportCouldnTRunTryAgain"))
                  : null
              }
            />
          ) : step === "done" && result ? (
            <DoneStep
              result={result}
              object={result.object}
              onImportAnother={() => start(result.object)}
            />
          ) : null}
        </Suspense>
      )}
    </div>
  );
}
