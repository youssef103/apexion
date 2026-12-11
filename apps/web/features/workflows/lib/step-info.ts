export type StepInfo = {
  /** Runs that reached the step in the last days (distinct runs). */
  ran: number;
  /** Runs that failed at the step in the same window. */
  failed: number;
  /** The worst publish-check finding on the step, if any. */
  issue?: "error" | "warning";
};

type StepStat = { stepId: string; ran: number; failed: number };
type StepIssue = { nodeId: string | null; severity: "error" | "warning" };

/** Joins run counts and publish checks into one lookup per step id. */
export function buildStepInfo(
  stats: readonly StepStat[] | undefined,
  issues: readonly StepIssue[],
): Record<string, StepInfo> {
  const result: Record<string, StepInfo> = {};
  for (const stat of stats ?? []) {
    result[stat.stepId] = { ran: stat.ran, failed: stat.failed };
  }
  for (const issue of issues) {
    if (!issue.nodeId) continue;
    const info = (result[issue.nodeId] ??= { ran: 0, failed: 0 });
    if (issue.severity === "error" || info.issue === undefined) {
      info.issue = issue.severity;
    }
  }
  return result;
}

export function hasStepInfo(info: StepInfo | undefined): info is StepInfo {
  return Boolean(info && (info.ran > 0 || info.failed > 0 || info.issue));
}
