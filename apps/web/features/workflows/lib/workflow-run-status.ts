export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

export type WorkflowStepBadge = "done" | "failed" | "running" | null;

export function workflowStepBadge(
  status: StepRunStatus | undefined,
  isActiveStep: boolean,
  isRetrying: boolean,
): WorkflowStepBadge {
  if (isRetrying || isActiveStep) return "running";
  if (status === "failed") return "failed";
  if (status === "ran" || status === "skipped") return "done";
  return null;
}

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
  durationMs?: number | null;
  attempt?: number | null;
};

export type WorkflowLogPage<T extends RunLogEntry = RunLogEntry> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

/** Loads all pages from a single run-scoped log query. */
export async function loadWorkflowRunLogs<T extends RunLogEntry>(
  fetchPage: (page: number) => Promise<WorkflowLogPage<T>>,
): Promise<WorkflowLogPage<T>> {
  const firstPage = await fetchPage(1);
  const items = [...firstPage.items];
  const seen = new Set(items.map((item) => item.id));
  const pageCount = Math.ceil(firstPage.total / firstPage.pageSize);

  for (let page = 2; page <= pageCount; page += 1) {
    const result = await fetchPage(page);
    for (const item of result.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }

  return { ...firstPage, items };
}

export type WorkflowStepStatus = {
  latestRunId: string | null;
  latestRunLogs: RunLogEntry[];
  statusByStep: Record<string, StepRunStatus>;
  errorByStep: Record<string, string>;
  runtimeErrors: Array<{ stepId: string; stepName: string; message: string }>;
  activeStepId: string | null;
  isRunning: boolean;
  latestFailure: WorkflowRunFailureSummary | null;
  hasError: boolean;
};

export type WorkflowRunStatusSnapshot = {
  runId: string | null;
  isRunning: boolean;
  latestLogs: readonly RunLogEntry[];
  steps: readonly RunLogEntry[];
};

/**
 * Derives canvas and panel state from execution logs, which arrive newest
 * first. Pure so the success, failure and active-run rules can be tested.
 */
export function deriveWorkflowStatus(
  logs: readonly RunLogEntry[],
  isRunning: boolean,
  runId?: string | null,
): WorkflowStepStatus {
  const statusByStep: Record<string, StepRunStatus> = {};
  const errorByStep: Record<string, string> = {};
  const runtimeErrors: WorkflowStepStatus["runtimeErrors"] = [];
  const newest = logs[0];
  const latestRunId = newest?.runId ?? runId ?? null;
  const runLogs = latestRunId
    ? logs.filter((log) => log.runId === latestRunId)
    : [];

  for (const log of runLogs) {
    if (!log.stepId) continue;
    if (statusByStep[log.stepId]) continue;
    statusByStep[log.stepId] = log.status;
    if (log.status === "failed") {
      errorByStep[log.stepId] = log.message;
      runtimeErrors.push({
        stepId: log.stepId,
        stepName: log.stepName,
        message: log.message,
      });
    }
  }

  const activeStepId = isRunning && newest?.stepId ? newest.stepId : null;
  const latestRunLogs = runLogs.slice().reverse();
  const latestFailure =
    newest?.stepId && newest.status === "failed"
      ? {
          runId: newest.runId,
          stepId: newest.stepId,
          stepName: newest.stepName,
          message: newest.message,
        }
      : null;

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
}

export function deriveWorkflowStatusFromSnapshot(
  snapshot: WorkflowRunStatusSnapshot,
): WorkflowStepStatus {
  const byId = new Map<string, RunLogEntry>();
  for (const log of [...snapshot.latestLogs, ...snapshot.steps]) {
    byId.set(log.id, log);
  }
  const logs = [...byId.values()].sort(
    (left, right) =>
      Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
      right.id.localeCompare(left.id),
  );
  return deriveWorkflowStatus(logs, snapshot.isRunning, snapshot.runId);
}
