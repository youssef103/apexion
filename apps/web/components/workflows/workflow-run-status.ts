export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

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

/**
 * Derives canvas and panel state from execution logs, which arrive newest
 * first. Pure so the success, failure and active-run rules can be tested.
 */
export function deriveWorkflowStatus(
  logs: readonly RunLogEntry[],
  isRunning: boolean,
): WorkflowStepStatus {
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
      if (logs[0] === log) {
        latestFailure ??= {
          runId: log.runId,
          stepId: log.stepId,
          stepName: log.stepName,
          message: log.message,
        };
      }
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
}
