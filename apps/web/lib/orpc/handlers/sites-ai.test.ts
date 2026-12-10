import assert from "node:assert/strict";
import test, { mock } from "node:test";

type Call = { name: string; input?: unknown };
const calls: Call[] = [];
const state: {
  burst: { allowed: boolean; retryAfterMs: number };
  reservation: { status: string; used: number };
  usageError: unknown;
} = {
  burst: { allowed: true, retryAfterMs: 0 },
  reservation: { status: "reserved", used: 1 },
  usageError: null,
};

mock.module("@systemcraft/db", {
  namedExports: {
    reserveSiteAiRequest: async (input: unknown) => {
      calls.push({ name: "reserve", input });
      return state.reservation;
    },
    commitSiteAiRequest: async (input: unknown) => {
      calls.push({ name: "commit", input });
      return true;
    },
    refundSiteAiRequest: async (input: unknown) => {
      calls.push({ name: "refund", input });
      return true;
    },
    getSiteAiUsageForPeriod: async () => {
      if (state.usageError) throw state.usageError;
      return { used: 7, inputTokens: 0, outputTokens: 0 };
    },
  },
});
mock.module("@/platform/security/shared-rate-limit", {
  namedExports: {
    checkSharedLimit: async () => {
      calls.push({ name: "burst" });
      return { ...state.burst, remaining: 0 };
    },
  },
});
mock.module("@/lib/sites/ai/generate", {
  namedExports: {
    generateWithProvider: async () => {
      calls.push({ name: "generate" });
      return {
        output: { text: "Fine" },
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  },
});
// Any `ownerProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy(
  {},
  { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) },
);
mock.module("../procedures", { namedExports: { ownerProcedure: chain } });

const handlers = await import("./sites-ai.ts");

const input = {
  requestId: "req-00000001",
  blockType: "text",
  text: "hello",
  locale: "en",
};
const run = (
  fn: unknown,
  features: Record<string, boolean>,
  args: unknown = input,
) =>
  (fn as (a: { context: object; input: unknown }) => Promise<unknown>)({
    // Site AI needs a site builder to work in, so one is always on here.
    context: {
      workspaceId: "ws-1",
      workspaceFeatures: { funnels: true, ...features },
    },
    input: args,
  });
const names = () => calls.map((call) => call.name);

function reset() {
  calls.length = 0;
  state.burst = { allowed: true, retryAfterMs: 0 };
  state.reservation = { status: "reserved", used: 1 };
  state.usageError = null;
}

test("with the flag off nothing is limited, reserved or generated", async () => {
  reset();
  await assert.rejects(
    run(handlers.aiRewrite, { siteAi: false }),
    (error: { code?: string }) => error.code === "FEATURE_DISABLED",
  );
  assert.deepEqual(names(), []);
  await assert.rejects(
    run(handlers.getAiUsage, { siteAi: false }, undefined),
    (error: { code?: string }) => error.code === "FEATURE_DISABLED",
  );
});

test("a denied burst window rejects with the retry time and reserves nothing", async () => {
  reset();
  state.burst = { allowed: false, retryAfterMs: 1_200 };
  await assert.rejects(
    run(handlers.aiRewrite, { siteAi: true }),
    (error: { code?: string; data?: { retryAfterSeconds?: number } }) =>
      error.code === "SITE_AI_RATE_LIMITED" &&
      error.data?.retryAfterSeconds === 2,
  );
  assert.deepEqual(names(), ["burst"]);
});

test("an exhausted quota maps to the typed error with usage and never calls the model", async () => {
  reset();
  state.reservation = { status: "exhausted", used: 200 };
  await assert.rejects(
    run(handlers.aiRewrite, { siteAi: true }),
    (error: {
      code?: string;
      data?: { used?: number; limit?: number; resetsAt?: string };
    }) =>
      error.code === "SITE_AI_QUOTA_EXHAUSTED" &&
      error.data?.used === 200 &&
      error.data?.limit === 200 &&
      typeof error.data?.resetsAt === "string",
  );
  assert.deepEqual(names(), ["burst", "reserve"]);
});

test("a granted request reserves, generates and commits once", async () => {
  reset();
  const result = (await run(handlers.aiRewrite, { siteAi: true })) as {
    text: string;
  };
  assert.equal(result.text, "Fine");
  assert.deepEqual(names(), ["burst", "reserve", "generate", "commit"]);
});

test("a duplicate request id fails typed and never reaches the model", async () => {
  reset();
  // A duplicate id never reaches the model and is reported as such.
  state.reservation = { status: "duplicate", used: 0 };
  await assert.rejects(
    run(handlers.aiRewrite, { siteAi: true }),
    (error: { code?: string; data?: { reason?: string } }) =>
      error.code === "SITE_AI_FAILED" &&
      error.data?.reason === "duplicate_request",
  );
  assert.ok(!names().includes("generate"));
});

test("getAiUsage treats only a missing ledger as empty", async () => {
  reset();
  const ok = (await run(handlers.getAiUsage, { siteAi: true }, undefined)) as {
    used: number;
    limit: number;
  };
  assert.equal(ok.used, 7);
  assert.equal(ok.limit, 200);

  state.usageError = Object.assign(new Error("tables missing"), {
    name: "SiteAiLedgerUnavailableError",
  });
  const empty = (await run(
    handlers.getAiUsage,
    { siteAi: true },
    undefined,
  )) as {
    used: number;
  };
  assert.equal(empty.used, 0);

  state.usageError = new Error("connection refused");
  await assert.rejects(
    run(handlers.getAiUsage, { siteAi: true }, undefined),
    /connection refused/,
  );
});
