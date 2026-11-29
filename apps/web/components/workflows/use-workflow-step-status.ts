"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";

export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

/** How often the canvas re-reads the log while a run is still active. */
const LIVE_POLL_MS = 3_000;

export type WorkflowRunFailureSummary = {
  runId: string;
  stepId: string | null;
  stepName: string;
  message: string;
};

export type RunLogEntry = {
  id: string;
  runId: string;
  stepId: string | null;
  stepName: string;
  status: StepRunStatus;
  message: string;
  createdAt: string;
};

export type WorkflowStepStatus = {
  /** The newest run's entries, oldest first, so they read like the run did. */
  latestRunId: string | null;
  latestRunLogs: RunLogEntry[];
  statusByStep: Record<string, StepRunStatus>;
  errorByStep: Record<string, string>;
  runtimeErrors: Array<{ stepId: string; stepName: string; message: string }>;
  /** The step the active run is on now: the newest log entry while it runs. */
  activeStepId: string | null;
  isRunning: boolean;
  latestFailure: WorkflowRunFailureSummary | null;
  hasError: boolean;
};

/** Derives per-step run feedback from the persisted execution log, live while runs are active. */
export function useWorkflowStepStatus(workflowId: string): WorkflowStepStatus {
  const enrollments = useQuery(
    orpc.workflows.enrollments.queryOptions({
      input: { workflowId, page: 1, pageSize: 10 },
      refetchInterval: LIVE_POLL_MS,
    }),
  );
  const isRunning =
    enrollments.data?.items.some((item) => item.status === "active") ?? false;

  const { data } = useQuery(
    orpc.workflows.logs.queryOptions({
      input: { workflowId, page: 1, pageSize: 100 },
      refetchInterval: isRunning ? LIVE_POLL_MS : false,
    }),
  );

  return useMemo(() => {
    // Logs arrive newest first.
    const logs = data?.items ?? [];
    const statusByStep: Record<string, StepRunStatus> = {};
    const errorByStep: Record<string, string> = {};
    const runtimeErrors: WorkflowStepStatus["runtimeErrors"] = [];
    let latestFailure: WorkflowRunFailureSummary | null = null;

    for (const log of logs) {
      if (!log.stepId) continue;
      if (!statusByStep[log.stepId]) statusByStep[log.stepId] = log.status;
      if (log.status === "failed") {
        if (!errorByStep[log.stepId]) {
          errorByStep[log.stepId] = log.message;
          runtimeErrors.push({
            stepId: log.stepId,
            stepName: log.stepName,
            message: log.message,
          });
        }
        // Only a failure that is still the newest log is an open failure.
        if (logs[0] === log)
          latestFailure ??= {
            runId: log.runId,
            stepId: log.stepId,
            stepName: log.stepName,
            message: log.message,
          };
      }
    }

    const newest = logs[0];
    const activeStepId = isRunning && newest?.stepId ? newest.stepId : null;
    const latestRunId = newest?.runId ?? null;
    const latestRunLogs = logs
      .filter((log) => log.runId === latestRunId)
      .slice()
      .reverse();

    return {
      latestRunId,
      latestRunLogs,
      statusByStep,
      errorByStep,
      runtimeErrors,
      activeStepId,
      isRunning,
      latestFailure,
      hasError: latestFailure !== null,
    };
  }, [data, isRunning]);
}
