import assert from "node:assert/strict";
import test from "node:test";
import { runMetered, SiteAiMeterError, type SiteAiLedger } from "./metered.ts";

const request = {
  workspaceId: "ws",
  requestId: "req-00000001",
  operation: "seo",
};

function ledger(overrides: Partial<SiteAiLedger> = {}) {
  const calls: string[] = [];
  const base: SiteAiLedger = {
    reserve: async () => {
      calls.push("reserve");
      return { status: "reserved", used: 4 };
    },
    commit: async () => {
      calls.push("commit");
      return true;
    },
    refund: async () => {
      calls.push("refund");
      return true;
    },
  };
  return { calls, ledger: { ...base, ...overrides } };
}
const clock = () => new Date("2026-12-31T23:59:00Z");

test("quota usage reports the reserved count and the reset time", async () => {
  const l = ledger();
  const result = await runMetered(
    { ledger: l.ledger, now: clock, limit: 10 },
    request,
    async () => ({ value: "x", inputTokens: 1, outputTokens: 2 }),
  );
  assert.deepEqual(result.usage, {
    used: 4,
    limit: 10,
    resetsAt: "2027-01-01T00:00:00.000Z",
  });
  assert.deepEqual(l.calls, ["reserve", "commit"]);
});

test("a failing commit does not fail the request", async () => {
  const logs: string[] = [];
  const l = ledger({
    commit: async () => {
      throw new Error("db down");
    },
  });
  const result = await runMetered(
    {
      ledger: l.ledger,
      now: clock,
      limit: 10,
      log: (event) => logs.push(event),
    },
    request,
    async () => ({ value: "kept", inputTokens: 1, outputTokens: 1 }),
  );
  assert.equal(result.value, "kept");
  assert.deepEqual(logs, ["commit_failed"]);
});

test("a failing refund is logged and the original error still surfaces", async () => {
  const logs: string[] = [];
  const l = ledger({
    refund: async () => {
      throw new Error("db down");
    },
  });
  await assert.rejects(
    runMetered(
      {
        ledger: l.ledger,
        now: clock,
        limit: 10,
        log: (event) => logs.push(event),
      },
      request,
      async () => {
        throw new Error("model down");
      },
    ),
    (error: unknown) =>
      error instanceof SiteAiMeterError && error.reason === "provider_error",
  );
  assert.deepEqual(logs, ["refund_failed", "failed"]);
});

test("logs never carry request content", async () => {
  const seen: unknown[] = [];
  const l = ledger();
  await assert.rejects(
    runMetered(
      {
        ledger: l.ledger,
        now: clock,
        limit: 10,
        log: (event, details) => seen.push([event, details]),
      },
      request,
      async () => {
        throw new Error("SECRET PROMPT TEXT");
      },
    ),
  );
  assert.ok(!JSON.stringify(seen).includes("SECRET"));
});
