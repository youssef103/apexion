"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";

export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

export type WorkflowStepStatus = {
  statusByStep: Record<string, StepRunStatus>;
  errorByStep: Record<string, string>;
  runtimeErrors: Array<{ stepId: string; stepName: string; message: string }>;
  activeStepId: string | null;
  hasError: boolean;
};

/** Derives per-step run feedback from the persisted execution log. */
export function useWorkflowStepStatus(workflowId: string): WorkflowStepStatus {
  const { data } = useQuery(
    orpc.workflows.logs.queryOptions({
      input: { workflowId, page: 1, pageSize: 100 },
    }),
  );

  return useMemo(() => {
    const logs = data?.items ?? [];
    const statusByStep: Record<string, StepRunStatus> = {};
    const errorByStep: Record<string, string> = {};
    let activeStepId: string | null = null;
    let hasError = false;
    const runtimeErrors: WorkflowStepStatus["runtimeErrors"] = [];

    for (const log of logs) {
      if (!log.stepId) continue;
      if (!statusByStep[log.stepId]) statusByStep[log.stepId] = log.status;
      if (log.status === "failed" && !errorByStep[log.stepId]) {
        errorByStep[log.stepId] = log.message;
        runtimeErrors.push({
          stepId: log.stepId,
          stepName: log.stepName,
          message: log.message,
        });
        hasError = true;
      }
      if (log.status === "waiting" && !activeStepId) activeStepId = log.stepId;
    }
    if (!activeStepId && logs.length > 0 && logs[0]!.stepId) {
      activeStepId = logs[0]!.stepId;
    }
    return {
      statusByStep,
      errorByStep,
      runtimeErrors,
      activeStepId,
      hasError,
    };
  }, [data]);
}
