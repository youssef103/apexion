"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";
import {
  deriveWorkflowStatus,
  type WorkflowStepStatus,
} from "./workflow-run-status";

export type {
  RunLogEntry,
  StepRunStatus,
  WorkflowRunFailureSummary,
  WorkflowStepStatus,
} from "./workflow-run-status";

/** How often the canvas re-reads the log while a run is still active. */
const LIVE_POLL_MS = 3_000;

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

  return useMemo(
    () => deriveWorkflowStatus(data?.items ?? [], isRunning),
    [data, isRunning],
  );
}
