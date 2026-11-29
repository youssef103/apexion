import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveWorkflowStatus,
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
  assert.deepEqual(status.latestRunLogs.map((log) => log.stepId), ["a", "b"]);
});

test("a failed newest step exposes its message for the error panel and retry", () => {
  const status = deriveWorkflowStatus(
    [entry("b", "failed", 2), entry("a", "ran", 1)],
    false,
  );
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

test("the active step is the newest log while a run is active", () => {
  const status = deriveWorkflowStatus(
    [entry("b", "waiting", 2), entry("a", "ran", 1)],
    true,
  );
  assert.equal(status.activeStepId, "b");
  assert.equal(status.isRunning, true);
});
