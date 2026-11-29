"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Loader2Icon,
} from "lucide-react";
import { Button } from "@systemcraft/design-system/ui/button";
import { cn } from "@/lib/utils";
import type { RunLogEntry } from "./use-workflow-step-status";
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
  open,
  onOpenChange,
}: {
  runId: string | null;
  entries: RunLogEntry[];
  isRunning: boolean;
  focusedStepId: string | null;
  onFocusStep: (stepId: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("workflows.runLog");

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
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {t("running")}
            </span>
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

      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(12rem,18rem)_1fr] overflow-hidden">
          <ol className="min-h-0 overflow-y-auto border-r p-2">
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
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {entry.stepName}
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
                {selected.status === "failed" && runId ? (
                  <RunFailureCard
                    runId={runId}
                    stepName={selected.stepName}
                    message={selected.message}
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
      )}
    </section>
  );
}

function StepStatusIcon({ status }: { status: RunLogEntry["status"] }) {
  if (status === "failed") {
    return (
      <AlertTriangleIcon
        className="size-3.5 shrink-0 text-destructive"
        aria-label="failed"
      />
    );
  }
  if (status === "waiting") {
    return (
      <Loader2Icon
        className="size-3.5 shrink-0 text-primary motion-safe:animate-spin"
        aria-label="running"
      />
    );
  }
  return (
    <CheckIcon
      className="size-3.5 shrink-0 text-emerald-600"
      aria-label="completed"
    />
  );
}
