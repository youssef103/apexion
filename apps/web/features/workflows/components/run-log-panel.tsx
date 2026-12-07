"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SquareIcon,
} from "lucide-react";
import { Button } from "@systemcraft/design-system/ui/button";
import { cn } from "@/lib/utils";
import type { RunLogEntry } from "@/features/workflows/hooks/use-workflow-step-status";
import { RunFailureCard } from "./run-failure-card";

/**
 * Logs of the newest run, one row per step in execution order. Selecting a
 * failed step shows its message and stack; the latest step's row is what the
 * canvas highlights while the run is active.
 */
export function RunLogPanel({
  runId,
  entries,
  isRunning,
  focusedStepId,
  onFocusStep,
  onOpenStep,
  onRetry,
  onStop,
  isRetrying,
  isStopping,
  open,
  onOpenChange,
}: {
  runId: string | null;
  entries: RunLogEntry[];
  isRunning: boolean;
  focusedStepId: string | null;
  onFocusStep: (stepId: string) => void;
  onOpenStep: (stepId: string) => void;
  onRetry: (runId: string) => Promise<void>;
  onStop: (runId: string) => Promise<void>;
  isRetrying: boolean;
  isStopping: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("workflows.runLog");
  const metadata = (entry: RunLogEntry) =>
    [
      entry.durationMs === null || entry.durationMs === undefined
        ? null
        : t(
            entry.durationMs < 1_000
              ? "durationMilliseconds"
              : "durationSeconds",
            {
              value: new Intl.NumberFormat(locale, {
                maximumFractionDigits: 1,
              }).format(
                entry.durationMs < 1_000
                  ? entry.durationMs
                  : entry.durationMs / 1_000,
              ),
            },
          ),
      entry.attempt === null || entry.attempt === undefined
        ? null
        : t("attempt", { count: entry.attempt }),
    ]
      .filter((item): item is string => item !== null)
      .join(" · ");

  // One row per step, keeping the step's latest entry (a retried step shows its newest outcome).
  const rows = useMemo(() => {
    const byStep = new Map<string, RunLogEntry>();
    for (const entry of entries) {
      byStep.set(entry.stepId ?? entry.id, entry);
    }
    return [...byStep.values()];
  }, [entries]);

  const selected = useMemo(
    () =>
      focusedStepId
        ? ([...entries]
            .reverse()
            .find((entry) => entry.stepId === focusedStepId) ?? null)
        : null,
    [entries, focusedStepId],
  );

  if (!open) {
    return (
      <div className="flex justify-end border-t bg-background px-3 py-1.5">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={false}
          onClick={() => onOpenChange(true)}
        >
          <ChevronUpIcon className="size-3.5" aria-hidden="true" />
          {t("show")}
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-label={t("title")}
      className="flex h-88 shrink-0 flex-col border-t bg-background"
    >
      <header className="flex items-center justify-between gap-3 border-b px-4 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">{t("title")}</h2>
          {isRunning ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                {t("running")}
              </span>
              {runId ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isStopping}
                  onClick={() => void onStop(runId)}
                >
                  <SquareIcon className="size-3" aria-hidden="true" />
                  {isStopping ? t("stopping") : t("stop")}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded
          onClick={() => onOpenChange(false)}
        >
          <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          {t("hide")}
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(14rem,20rem)_minmax(12rem,18rem)_1fr] overflow-hidden">
        <section
          aria-label={t("chatTitle")}
          className="flex min-h-0 flex-col border-r"
        >
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
            <h3 className="text-xs font-semibold">{t("chatTitle")}</h3>
            {runId ? (
              <span className="truncate text-[10px] text-muted-foreground">
                {t("session")} {runId.slice(0, 8)}
              </span>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {entries.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("noMessages")}</p>
            ) : (
              entries.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    "max-w-[92%] rounded-lg border px-2.5 py-1.5 text-xs",
                    entry.status === "failed"
                      ? "border-destructive/40 bg-destructive/5 text-destructive"
                      : "bg-muted",
                  )}
                >
                  <div className="flex items-center gap-1.5 font-medium">
                    <StepStatusIcon status={entry.status} />
                    <span>{entry.stepName}</span>
                  </div>
                  <p className="mt-0.5 break-words text-muted-foreground">
                    {entry.message}
                  </p>
                </div>
              ))
            )}
          </div>
          <div className="border-t px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
            {t("chatHint")}
          </div>
        </section>

        <ol className="min-h-0 overflow-y-auto border-r p-2">
          {rows.length === 0 ? (
            <li className="px-2 py-2 text-xs text-muted-foreground">
              {t("empty")}
            </li>
          ) : null}
          {rows.map((entry) => {
            const focused = entry.stepId === focusedStepId;
            return (
              <li key={entry.stepId ?? entry.id}>
                <button
                  type="button"
                  aria-pressed={focused}
                  disabled={!entry.stepId}
                  onClick={() => entry.stepId && onFocusStep(entry.stepId)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent",
                    focused && "bg-muted",
                  )}
                >
                  <StepStatusIcon status={entry.status} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {entry.stepName}
                    </span>
                    {metadata(entry) ? (
                      <span className="block truncate text-[10px] text-muted-foreground tabular-nums">
                        {metadata(entry)}
                      </span>
                    ) : null}
                  </span>
                  <time
                    dateTime={entry.createdAt}
                    className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
                  >
                    {new Date(entry.createdAt).toLocaleTimeString()}
                  </time>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="min-h-0 overflow-y-auto p-4 text-sm">
          {selected ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <StepStatusIcon status={selected.status} />
                <h3 className="font-semibold">{selected.stepName}</h3>
                <span className="text-xs text-muted-foreground">
                  {t(`status.${selected.status}`)}
                </span>
              </div>
              {metadata(selected) ? (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {metadata(selected)}
                </p>
              ) : null}
              {selected.status === "failed" && runId && selected.stepId ? (
                <RunFailureCard
                  runId={runId}
                  stepId={selected.stepId}
                  failureLogId={selected.id}
                  stepName={selected.stepName}
                  message={selected.message}
                  isRunning={isRunning}
                  isRetrying={isRetrying}
                  onRetry={onRetry}
                  onOpenStep={(stepId) => {
                    onOpenChange(false);
                    onOpenStep(stepId);
                  }}
                />
              ) : (
                <p className="text-muted-foreground">{selected.message}</p>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground">{t("selectStep")}</p>
          )}
        </div>
      </div>
    </section>
  );
}

function StepStatusIcon({ status }: { status: RunLogEntry["status"] }) {
  const tA11y = useTranslations("a11y");
  if (status === "failed") {
    return (
      <AlertTriangleIcon
        className="size-3.5 shrink-0 text-destructive"
        aria-label={tA11y("failed")}
      />
    );
  }
  if (status === "waiting") {
    return (
      <SquareIcon
        className="size-3.5 shrink-0 text-primary"
        aria-label={tA11y("running")}
      />
    );
  }
  return (
    <CheckIcon
      className="size-3.5 shrink-0 text-emerald-600"
      aria-label={tA11y("completed")}
    />
  );
}
