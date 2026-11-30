"use client";

import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangleIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@systemcraft/design-system/ui/button";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

/**
 * The failed step of the latest run, with its recorded stack (loaded on demand)
 * and a retry that requeues the run from that step.
 */
export function RunFailureCard({
  runId,
  stepId,
  failureLogId,
  stepName,
  message,
  isRunning,
  isRetrying,
  onRetry,
  onOpenStep,
}: {
  runId: string;
  stepId: string;
  failureLogId: string;
  stepName: string;
  message: string;
  isRunning: boolean;
  isRetrying: boolean;
  onRetry: (runId: string) => Promise<void>;
  onOpenStep: (stepId: string) => void;
}) {
  const t = useTranslations("workflows.runFailure");
  const queryClient = useQueryClient();
  const [dismissedFailureLogId, setDismissedFailureLogId] = useState<
    string | null
  >(null);
  const [showStack, setShowStack] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const previousFailureLogId = useRef(failureLogId);

  const failureOptions = useMemo(
    () => orpc.workflows.runFailure.queryOptions({ input: { runId } }),
    [runId],
  );
  const failure = useQuery({
    ...failureOptions,
    enabled: showStack,
  });

  useEffect(() => {
    if (previousFailureLogId.current === failureLogId) return;
    previousFailureLogId.current = failureLogId;
    setRetryError(null);
    void queryClient.invalidateQueries({ queryKey: failureOptions.queryKey });
  }, [failureLogId, failureOptions.queryKey, queryClient]);

  if (dismissedFailureLogId === failureLogId) return null;

  const stack = failure.data
    ? failure.data.message.split("\n").slice(1).join("\n").trim()
    : "";

  return (
    <section
      role="alert"
      aria-labelledby={`run-failure-${runId}`}
      className="mx-4 mt-3 flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangleIcon
          className="mt-0.5 size-4 shrink-0 text-destructive"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h2 id={`run-failure-${runId}`} className="text-sm font-semibold">
            {t("title")}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {t("message", { step: stepName })}
          </p>
          <p className="mt-1 text-sm break-words">{message}</p>
          {failure.data ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {t("attempts", { count: failure.data.attempts })}
            </p>
          ) : null}
        </div>
      </div>

      {showStack ? (
        <div>
          {failure.isPending ? (
            <LoadingRegion label={t("loadingStack")}>
              <SkeletonRows rows={4} />
            </LoadingRegion>
          ) : stack ? (
            <pre
              tabIndex={0}
              className={cn(
                "max-h-56 overflow-auto rounded-md border bg-background p-3 text-xs leading-relaxed",
              )}
            >
              {stack}
            </pre>
          ) : (
            <p className="text-xs text-muted-foreground">{t("noStack")}</p>
          )}
        </div>
      ) : null}

      {retryError ? (
        <p role="status" className="text-xs text-destructive">
          {retryError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onOpenStep(stepId)}>
          {t("editStep")}
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setRetryError(null);
            void onRetry(runId).catch(() => setRetryError(t("retryFailed")));
          }}
          disabled={isRunning || isRetrying}
        >
          <RotateCcwIcon className="size-3.5" aria-hidden="true" />
          {isRunning || isRetrying ? t("retrying") : t("retry")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={showStack}
          onClick={() => setShowStack((value) => !value)}
        >
          {showStack ? t("hideStack") : t("showStack")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDismissedFailureLogId(failureLogId)}
        >
          {t("dismiss")}
        </Button>
      </div>
    </section>
  );
}
