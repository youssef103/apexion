import assert from "node:assert/strict";
import test from "node:test";
import * as workflowRunStatus from "./workflow-run-status.ts";
import {
  deriveWorkflowStatus,
  loadWorkflowRunLogs,
  type RunLogEntry,
} from "./workflow-run-status.ts";

function entry(
  stepId: string,
  status: RunLogEntry["status"],
  index: number,
  runId = "run-1",
): RunLogEntry {
  return {
    id: `log-${index}`,
    runId,
    stepId,
    stepName: `Step ${stepId}`,
    status,
    message: status === "failed" ? "Webhook failed: 500" : "Step applied",
    createdAt: new Date(Date.UTC(2026, 10, 29, 10, index)).toISOString(),
    durationMs: null,
    attempt: null,
  };
}

test("successful steps are marked ran with no error", () => {
  const status = deriveWorkflowStatus(
    [entry("b", "ran", 2), entry("a", "ran", 1)],
    false,
  );
  assert.deepEqual(status.statusByStep, { a: "ran", b: "ran" });
  assert.deepEqual(status.errorByStep, {});
  assert.equal(status.hasError, false);
  assert.deepEqual(
    status.latestRunLogs.map((log) => log.stepId),
    ["a", "b"],
  );
});

test("a failed newest step exposes its message for the error panel and retry", () => {
  const status = deriveWorkflowStatus(
    [entry("b", "failed", 2), entry("a", "ran", 1)],
    false,
  );
  assert.deepEqual(status.statusByStep, { a: "ran", b: "failed" });
  assert.equal(status.errorByStep["a"], undefined);
  assert.equal(status.statusByStep["b"], "failed");
  assert.equal(status.errorByStep["b"], "Webhook failed: 500");
  assert.equal(status.runtimeErrors[0]?.stepName, "Step b");
  assert.equal(status.latestFailure?.stepId, "b");
  assert.equal(status.latestFailure?.message, "Webhook failed: 500");
  assert.equal(status.hasError, true);
});

test("an older failure is not shown once a newer step ran", () => {
  const status = deriveWorkflowStatus(
    [entry("c", "ran", 3), entry("b", "failed", 2), entry("a", "ran", 1)],
    false,
  );
  assert.equal(status.hasError, false);
  assert.equal(status.latestFailure, null);
  assert.equal(status.errorByStep["b"], "Webhook failed: 500");
});

test("canvas status only reflects steps from the latest run", () => {
  const status = deriveWorkflowStatus(
    [entry("a", "ran", 3, "run-2"), entry("b", "failed", 2, "run-1")],
    false,
  );
  assert.deepEqual(status.statusByStep, { a: "ran" });
  assert.deepEqual(status.errorByStep, {});
  assert.deepEqual(status.runtimeErrors, []);
});

test("a successful retry clears the step's previous failure status", () => {
  const status = deriveWorkflowStatus(
    [entry("a", "ran", 3), entry("a", "failed", 2)],
    false,
  );
  assert.deepEqual(status.statusByStep, { a: "ran" });
  assert.deepEqual(status.errorByStep, {});
  assert.deepEqual(status.runtimeErrors, []);
});

test("loads every page of a long run's execution logs", async () => {
  const allEntries = Array.from({ length: 205 }, (_, index) =>
    entry(`step-${index}`, "ran", 205 - index),
  );
  const requestedPages: number[] = [];

  const result = await loadWorkflowRunLogs(async (page) => {
    requestedPages.push(page);
    const start = (page - 1) * 100;
    return {
      items: allEntries.slice(start, start + 100),
      total: allEntries.length,
      page,
      pageSize: 100,
    };
  });

  assert.deepEqual(requestedPages, [1, 2, 3]);
  assert.equal(result.items.length, 205);
  assert.equal(result.items[204]?.stepId, "step-204");
});

test("the active step is the newest log while a run is active", () => {
  const status = deriveWorkflowStatus(
    [entry("b", "waiting", 2), entry("a", "ran", 1)],
    true,
  );
  assert.equal(status.activeStepId, "b");
  assert.equal(status.isRunning, true);
});

test("a failed step shows running while its retry is pending or active", () => {
  const badgeFor = Reflect.get(workflowRunStatus, "workflowStepBadge") as
    | ((
        status: RunLogEntry["status"],
        isActiveStep: boolean,
        isRetrying: boolean,
      ) => string | null)
    | undefined;

  assert.equal(badgeFor?.("failed", false, true), "running");
  assert.equal(badgeFor?.("failed", true, false), "running");
  assert.equal(badgeFor?.("failed", false, false), "failed");
});

test("retains the run id before the first execution event is recorded", () => {
  const status = deriveWorkflowStatus([], true, "run-early");
  assert.equal(status.latestRunId, "run-early");
  assert.equal(status.isRunning, true);
});

test("bounded run snapshots preserve current per-step status and active step", () => {
  const deriveFromSnapshot = Reflect.get(
    workflowRunStatus,
    "deriveWorkflowStatusFromSnapshot",
  ) as
    | ((snapshot: {
        runId: string | null;
        isRunning: boolean;
        latestLogs: RunLogEntry[];
        steps: RunLogEntry[];
      }) => ReturnType<typeof deriveWorkflowStatus>)
    | undefined;
  assert.ok(deriveFromSnapshot);

  const failed = { ...entry("a", "failed", 2), durationMs: 1_200, attempt: 2 };
  const recovered = { ...entry("a", "ran", 3), durationMs: 250, attempt: 3 };
  const active = entry("b", "waiting", 4);
  const status = deriveFromSnapshot({
    runId: "run-1",
    isRunning: true,
    latestLogs: [active, failed],
    steps: [recovered, active],
  });

  assert.deepEqual(status.statusByStep, { a: "ran", b: "waiting" });
  assert.deepEqual(status.errorByStep, {});
  assert.equal(status.latestRunId, "run-1");
  assert.equal(status.activeStepId, "b");
  const recoveredStatus = status.latestRunLogs.find(
    (log) => log.id === recovered.id,
  );
  assert.equal(recoveredStatus?.durationMs, 250);
  assert.equal(recoveredStatus?.attempt, 3);
});
