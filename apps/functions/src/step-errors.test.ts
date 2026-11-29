import assert from "node:assert/strict";
import test from "node:test";
import {
  errorDetails,
  PermanentStepError,
  withTimeout,
} from "./step-errors.ts";

test("withTimeout resolves work that finishes in time", async () => {
  assert.equal(await withTimeout(Promise.resolve(42), 1_000, "Step"), 42);
});

test("withTimeout rejects work that runs past the deadline", async () => {
  const slow = new Promise<never>(() => undefined);
  await assert.rejects(
    withTimeout(slow, 20, 'Step "Webhook"'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Step "Webhook" timed out after 0\.02s/);
      return true;
    },
  );
});

test("errorDetails keeps the message and the stack", () => {
  const error = new Error("boom");
  const details = errorDetails(error);
  assert.ok(details.startsWith("boom\n"));
  assert.ok(details.includes("at "));
  assert.equal(errorDetails("plain"), "plain");
});

test("PermanentStepError is distinguishable from transient failures", () => {
  assert.ok(new PermanentStepError("bad config") instanceof Error);
  assert.equal(new PermanentStepError("bad config").name, "PermanentStepError");
});
