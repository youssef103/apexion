"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ExecutionLog } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import {
  deriveWorkflowStatus,
  deriveWorkflowStatusFromSnapshot,
  loadWorkflowRunLogs,
  type RunLogEntry,
  type WorkflowStepStatus,
} from "@/features/workflows/lib/workflow-run-status";

export type {
  RunLogEntry,
  StepRunStatus,
  WorkflowRunFailureSummary,
  WorkflowStepStatus,
} from "@/features/workflows/lib/workflow-run-status";

/** How often the canvas re-reads the log while a run is still active. */
const LIVE_POLL_MS = 3_000;

/** Polls compact step status; detailed history is read only while its panel is open. */
export function useWorkflowStepStatus(
  workflowId: string,
  loadHistory: boolean,
): WorkflowStepStatus {
  const statusQuery = useQuery({
    ...orpc.workflows.runStatus.queryOptions({ input: { workflowId } }),
    refetchInterval: LIVE_POLL_MS,
  });
  const snapshot = statusQuery.data;
  const historyQuery = useQuery({
    ...orpc.workflows.logs.queryOptions({
      input: {
        workflowId,
        ...(snapshot?.runId ? { runId: snapshot.runId } : {}),
        page: 1,
        pageSize: 100,
      },
    }),
    enabled: loadHistory && Boolean(snapshot?.runId),
    queryFn: async () => {
      const runId = snapshot?.runId;
      if (!runId) return { items: [], total: 0, page: 1, pageSize: 100 };
      return loadWorkflowRunLogs<ExecutionLog>((page) =>
        client.workflows.logs({ workflowId, runId, page, pageSize: 100 }),
      );
    },
  });

  const derived = useMemo(
    () =>
      snapshot
        ? deriveWorkflowStatusFromSnapshot(snapshot)
        : deriveWorkflowStatus([], false),
    [snapshot],
  );
  const latestRunLogs = useMemo(() => {
    if (!loadHistory || !snapshot?.runId) return derived.latestRunLogs;
    const byId = new Map<string, RunLogEntry>();
    for (const entry of historyQuery.data?.items ?? []) {
      byId.set(entry.id, entry);
    }
    for (const entry of snapshot.latestLogs) byId.set(entry.id, entry);
    return [...byId.values()].sort(
      (left, right) =>
        Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
        left.id.localeCompare(right.id),
    );
  }, [derived.latestRunLogs, historyQuery.data, loadHistory, snapshot]);

  return useMemo(
    () => ({ ...derived, latestRunLogs }),
    [derived, latestRunLogs],
  );
}
