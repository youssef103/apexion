"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AlertTriangleIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@systemcraft/design-system/ui/button";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

/**
 * The failed step of the latest run, with its recorded stack (loaded on demand)
 * and a retry that requeues the run from that step.
 */
export function RunFailureCard({
  runId,
  stepName,
  message,
}: {
  runId: string;
  stepName: string;
  message: string;
}) {
  const t = useTranslations("workflows.runFailure");
  const queryClient = useQueryClient();
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null);
  const [showStack, setShowStack] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const failure = useQuery(
    orpc.workflows.runFailure.queryOptions({
      input: { runId },
      enabled: showStack,
    }),
  );

  const retry = useMutation({
    mutationFn: () => client.workflows.retryRun({ runId }),
    onMutate: () => setRetryError(null),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.workflows.logs.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.workflows.enrollments.key(),
      });
    },
    onError: () => setRetryError(t("retryFailed")),
  });

  if (dismissedRunId === runId) return null;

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
            <p className="text-xs text-muted-foreground">{t("loadingStack")}</p>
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
        <Button
          size="sm"
          onClick={() => retry.mutate()}
          disabled={retry.isPending}
        >
          <RotateCcwIcon className="size-3.5" aria-hidden="true" />
          {retry.isPending ? t("retrying") : t("retry")}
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
          onClick={() => setDismissedRunId(runId)}
        >
          {t("dismiss")}
        </Button>
      </div>
    </section>
  );
}
