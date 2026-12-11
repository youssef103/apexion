import assert from "node:assert/strict";
import test from "node:test";
import { buildStepInfo, hasStepInfo } from "./step-info.ts";

test("buildStepInfo merges run counts with the worst issue per step", () => {
  const info = buildStepInfo(
    [{ stepId: "a", ran: 128, failed: 3 }],
    [
      { nodeId: "a", severity: "warning" },
      { nodeId: "a", severity: "error" },
      { nodeId: "b", severity: "warning" },
      { nodeId: null, severity: "error" },
    ],
  );
  assert.deepEqual(info["a"], { ran: 128, failed: 3, issue: "error" });
  assert.deepEqual(info["b"], { ran: 0, failed: 0, issue: "warning" });
  assert.equal(Object.keys(info).length, 2);
});

test("hasStepInfo is false for a step with nothing to show", () => {
  assert.equal(hasStepInfo(undefined), false);
  assert.equal(hasStepInfo({ ran: 0, failed: 0 }), false);
  assert.equal(hasStepInfo({ ran: 0, failed: 0, issue: "warning" }), true);
  assert.equal(hasStepInfo({ ran: 2, failed: 0 }), true);
});
