import assert from "node:assert/strict";
import test, { mock } from "node:test";

type Plan = { text: string; values: unknown[] };
type RequestRow = { state: string; period: string; updatedAt: number };
type UsageRow = { requests: number; inputTokens: number; outputTokens: number };

const requests = new Map<string, RequestRow>();
const usage = new Map<string, UsageRow>();
let failWith: unknown = null;
let globalQueriesDuringTransaction = 0;
let transactionActive = false;

type Record_ = (undo: () => void) => void;
const noRecord: Record_ = () => {};

function queryWith(record: Record_) {
  return (plan: Plan): Promise<Record<string, unknown>[]> =>
    Promise.resolve().then(() => run(plan, record));
}
const query = (plan: Plan) => {
  if (transactionActive) globalQueriesDuringTransaction += 1;
  return queryWith(noRecord)(plan);
};

function run(
  { text, values }: Plan,
  record: Record_,
): Record<string, unknown>[] {
  if (failWith) throw failWith;
  if (text.includes("WITH stale AS")) {
    const [ws] = values as string[];
    const expired = new Map<string, number>();
    const previousStates = new Map<string, string>();
    const previousCounts = new Map<string, number>();
    for (const [key, request] of requests) {
      if (
        key.startsWith(`${ws}|`) &&
        request.state === "reserved" &&
        request.updatedAt < Date.now() - 10 * 60_000
      ) {
        previousStates.set(key, request.state);
        request.state = "refunded";
        expired.set(request.period, (expired.get(request.period) ?? 0) + 1);
      }
    }
    for (const [expiredPeriod, count] of expired) {
      const row = usage.get(`${ws}|${expiredPeriod}`);
      if (row) {
        previousCounts.set(`${ws}|${expiredPeriod}`, row.requests);
        row.requests = Math.max(row.requests - count, 0);
      }
    }
    record(() => {
      for (const [key, state] of previousStates) requests.get(key)!.state = state;
      for (const [key, count] of previousCounts) usage.get(key)!.requests = count;
    });
    return [];
  }
  if (text.includes("INSERT INTO site_ai_requests")) {
    const [ws, rid, period] = values as string[];
    const key = `${ws}|${rid}`;
    const existing = requests.get(key);
    if (!existing) {
      requests.set(key, { state: "reserved", period: period!, updatedAt: Date.now() });
      record(() => requests.delete(key));
      return [{ id: key }];
    }
    if (existing.state !== "refunded") return [];
    const before = { ...existing };
    existing.state = "reserved";
    existing.period = period!;
    existing.updatedAt = Date.now();
    record(() => Object.assign(existing, before));
    return [{ id: key }];
  }
  if (text.includes("INSERT INTO site_ai_usage")) {
    const [ws, period, limit] = values as [string, string, number];
    const key = `${ws}|${period}`;
    const row = usage.get(key);
    if (!row) {
      usage.set(key, { requests: 1, inputTokens: 0, outputTokens: 0 });
      record(() => usage.delete(key));
      return [{ requests: 1 }];
    }
    if (row.requests >= limit) return [];
    row.requests += 1;
    record(() => (row.requests -= 1));
    return [{ requests: row.requests }];
  }
  if (text.includes("WITH done AS")) {
    const [tokensIn, tokensOut, ws, rid] = values as [
      number,
      number,
      string,
      string,
    ];
    const req = requests.get(`${ws}|${rid}`);
    if (!req || req.state !== "reserved") return [];
    req.state = "committed";
    const row = usage.get(`${ws}|${req.period}`)!;
    row.inputTokens += tokensIn;
    row.outputTokens += tokensOut;
    return [{ requests: row.requests }];
  }
  if (text.includes("WITH undone AS")) {
    const [ws, rid] = values as [string, string];
    const req = requests.get(`${ws}|${rid}`);
    if (!req || req.state !== "reserved") return [];
    req.state = "refunded";
    const row = usage.get(`${ws}|${req.period}`)!;
    row.requests = Math.max(row.requests - 1, 0);
    return [{ requests: row.requests }];
  }
  if (text.includes("FROM site_ai_usage")) {
    const [ws, period] = values as string[];
    const row = usage.get(`${ws}|${period}`);
    return row
      ? [
          {
            requests: row.requests,
            input_tokens: row.inputTokens,
            output_tokens: row.outputTokens,
          },
        ]
      : [];
  }
  throw new Error(`unexpected sql: ${text}`);
}

const sqlLog: string[] = [];
const raw = {
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    sqlLog.push(text);
    return {
      returnsRow: () => ({ build: (): Plan => ({ text, values }) }),
    };
  },
};
const db = {
  raw,
  runtime: () => ({ query }),
  transaction: async <T>(work: (tx: { query: typeof query }) => Promise<T>) => {
    const log: (() => void)[] = [];
    transactionActive = true;
    try {
      return await work({ query: queryWith((undo) => log.push(undo)) });
    } catch (error) {
      for (const undo of log.reverse()) undo();
      throw error;
    } finally {
      transactionActive = false;
    }
  },
};
mock.module("./client.ts", { namedExports: { getDb: () => db } });
const ledger = await import("./site-ai-usage.ts");

const ws = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const period = "2026-12";
const base = { workspaceId: ws, operation: "section", period, limit: 3 };

function reset() {
  requests.clear();
  usage.clear();
  failWith = null;
  globalQueriesDuringTransaction = 0;
}

test("reserve takes one unit per request and stops at the limit", async () => {
  reset();
  for (let n = 1; n <= 3; n += 1) {
    assert.deepEqual(
      await ledger.reserveSiteAiRequest({ ...base, requestId: `req-${n}` }),
      { status: "reserved", used: n },
    );
  }
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...base, requestId: "req-4" }),
    { status: "exhausted", used: 3 },
  );
  assert.equal(
    requests.has(`${ws}|req-4`),
    false,
    "the claim rolled back with the exhausted reservation",
  );
  assert.equal((await ledger.getSiteAiUsageForPeriod(ws, period)).used, 3);
});

test("concurrent reservations cannot exceed the limit", async () => {
  reset();
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, n) =>
      ledger.reserveSiteAiRequest({ ...base, requestId: `race-${n}` }),
    ),
  );
  assert.equal(results.filter((r) => r.status === "reserved").length, 3);
  assert.equal(results.filter((r) => r.status === "exhausted").length, 9);
  assert.equal(usage.get(`${ws}|${period}`)!.requests, 3);
});

test("quota exhaustion reads usage on the reservation transaction connection", async () => {
  reset();
  const limited = { ...base, limit: 1 };
  await ledger.reserveSiteAiRequest({ ...limited, requestId: "pool-1" });
  await ledger.reserveSiteAiRequest({ ...limited, requestId: "pool-2" });
  assert.equal(globalQueriesDuringTransaction, 0);
});

test("an abandoned reservation older than ten minutes is refunded before the next claim", async () => {
  reset();
  const limited = { ...base, limit: 1 };
  await ledger.reserveSiteAiRequest({ ...limited, requestId: "stale-1" });
  requests.get(`${ws}|stale-1`)!.updatedAt = Date.now() - 11 * 60_000;
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...limited, requestId: "fresh-1" }),
    { status: "reserved", used: 1 },
  );
  assert.equal(requests.get(`${ws}|stale-1`)?.state, "refunded");
});

test("stale reservation cleanup persists even when the new reservation is exhausted", async () => {
  reset();
  const normalLimit = { ...base, limit: 2 };
  await ledger.reserveSiteAiRequest({ ...normalLimit, requestId: "stale-2" });
  await ledger.reserveSiteAiRequest({ ...normalLimit, requestId: "fresh-2" });
  requests.get(`${ws}|stale-2`)!.updatedAt = Date.now() - 11 * 60_000;
  const result = await ledger.reserveSiteAiRequest({
    ...base,
    limit: 1,
    requestId: "over-limit",
  });
  assert.deepEqual(result, { status: "exhausted", used: 1 });
  assert.equal(requests.get(`${ws}|stale-2`)?.state, "refunded");
  assert.equal(usage.get(`${ws}|${period}`)?.requests, 1);
  assert.equal(requests.has(`${ws}|over-limit`), false);
});

test("zero quota still reclaims stale reservations", async () => {
  reset();
  await ledger.reserveSiteAiRequest({ ...base, requestId: "stale-disabled" });
  requests.get(`${ws}|stale-disabled`)!.updatedAt = Date.now() - 11 * 60_000;
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({
      ...base,
      limit: 0,
      requestId: "disabled-request",
    }),
    { status: "exhausted", used: 0 },
  );
  assert.equal(requests.get(`${ws}|stale-disabled`)?.state, "refunded");
});

test("the same request id is never charged twice", async () => {
  reset();
  const first = await ledger.reserveSiteAiRequest({
    ...base,
    requestId: "dup-1",
  });
  assert.equal(first.status, "reserved");
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...base, requestId: "dup-1" }),
    { status: "duplicate" },
    "in flight",
  );
  await ledger.commitSiteAiRequest({
    workspaceId: ws,
    requestId: "dup-1",
    inputTokens: 10,
    outputTokens: 5,
  });
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...base, requestId: "dup-1" }),
    { status: "duplicate" },
    "after commit",
  );
  assert.equal(usage.get(`${ws}|${period}`)!.requests, 1);
});

test("a refund frees the unit and lets the same id try again", async () => {
  reset();
  await ledger.reserveSiteAiRequest({ ...base, requestId: "retry-1" });
  assert.equal(
    await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "retry-1" }),
    true,
  );
  assert.equal(usage.get(`${ws}|${period}`)!.requests, 0);
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...base, requestId: "retry-1" }),
    { status: "reserved", used: 1 },
  );
});

test("refund is idempotent and never goes below zero or undoes a commit", async () => {
  reset();
  await ledger.reserveSiteAiRequest({ ...base, requestId: "r-1" });
  await ledger.reserveSiteAiRequest({ ...base, requestId: "r-2" });
  assert.equal(
    await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "r-1" }),
    true,
  );
  assert.equal(
    await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "r-1" }),
    false,
  );
  assert.equal(usage.get(`${ws}|${period}`)!.requests, 1);
  await ledger.commitSiteAiRequest({
    workspaceId: ws,
    requestId: "r-2",
    inputTokens: 1,
    outputTokens: 1,
  });
  assert.equal(
    await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "r-2" }),
    false,
  );
  assert.equal(
    await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "never" }),
    false,
  );
  assert.equal(usage.get(`${ws}|${period}`)!.requests, 1);
});

test("commit adds tokens once, clamps bad numbers, and ignores refunded requests", async () => {
  reset();
  await ledger.reserveSiteAiRequest({ ...base, requestId: "c-1" });
  assert.equal(
    await ledger.commitSiteAiRequest({
      workspaceId: ws,
      requestId: "c-1",
      inputTokens: 120,
      outputTokens: Number.NaN,
    }),
    true,
  );
  assert.equal(
    await ledger.commitSiteAiRequest({
      workspaceId: ws,
      requestId: "c-1",
      inputTokens: 120,
      outputTokens: 80,
    }),
    false,
    "a second commit adds nothing",
  );
  assert.deepEqual(await ledger.getSiteAiUsageForPeriod(ws, period), {
    used: 1,
    inputTokens: 120,
    outputTokens: 0,
  });
  await ledger.reserveSiteAiRequest({ ...base, requestId: "c-2" });
  await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "c-2" });
  assert.equal(
    await ledger.commitSiteAiRequest({
      workspaceId: ws,
      requestId: "c-2",
      inputTokens: 1,
      outputTokens: 1,
    }),
    false,
  );
});

test("workspaces and periods are counted separately", async () => {
  reset();
  await ledger.reserveSiteAiRequest({ ...base, requestId: "s-1" });
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({
      ...base,
      workspaceId: other,
      requestId: "s-1",
    }),
    { status: "reserved", used: 1 },
    "the same request id in another workspace is its own request",
  );
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({
      ...base,
      period: "2027-01",
      requestId: "s-2",
    }),
    { status: "reserved", used: 1 },
  );
  assert.equal((await ledger.getSiteAiUsageForPeriod(ws, period)).used, 1);
});

test("a zero limit never reserves", async () => {
  reset();
  assert.deepEqual(
    await ledger.reserveSiteAiRequest({ ...base, limit: 0, requestId: "z-1" }),
    { status: "exhausted", used: 0 },
  );
  assert.equal(requests.size, 0);
});

test("every statement is scoped by workspace and the cap is a guarded upsert", () => {
  const guarded = sqlLog.find((text) =>
    text.includes("INSERT INTO site_ai_usage"),
  );
  assert.ok(guarded);
  assert.match(guarded!, /ON CONFLICT \(workspace_id, period\) DO UPDATE/);
  assert.match(guarded!, /WHERE site_ai_usage\.requests < \?::int/);
  for (const text of sqlLog) assert.match(text, /workspace_id/);
});

test("commit and refund only act on a reserved request; reserve only reclaims a refunded one", async () => {
  reset();
  sqlLog.length = 0;
  await ledger.reserveSiteAiRequest({ ...base, requestId: "g-1" });
  await ledger.commitSiteAiRequest({
    workspaceId: ws,
    requestId: "g-1",
    inputTokens: 1,
    outputTokens: 1,
  });
  await ledger.reserveSiteAiRequest({ ...base, requestId: "g-2" });
  await ledger.refundSiteAiRequest({ workspaceId: ws, requestId: "g-2" });

  const commit = sqlLog.find((text) => text.includes("WITH done AS"));
  const refund = sqlLog.find((text) => text.includes("WITH undone AS"));
  const claim = sqlLog.find((text) =>
    text.includes("INSERT INTO site_ai_requests"),
  );
  assert.ok(commit && refund && claim);
  assert.match(commit!, /AND state = 'reserved'/);
  assert.match(commit!, /state = 'committed'/);
  assert.match(refund!, /AND state = 'reserved'/);
  assert.match(refund!, /SET state = 'refunded'/);
  // A committed or reserved id is never re-claimed; only a refunded one is.
  assert.match(claim!, /ON CONFLICT \(workspace_id, request_id\) DO UPDATE/);
  assert.match(claim!, /WHERE site_ai_requests\.state = 'refunded'/);
});

test("a missing table is reported as unavailable", async () => {
  reset();
  failWith = Object.assign(
    new Error('relation "site_ai_usage" does not exist'),
    {
      sqlState: "42P01",
    },
  );
  await assert.rejects(
    ledger.reserveSiteAiRequest({ ...base, requestId: "m-1" }),
    (error: Error) => error.name === "SiteAiLedgerUnavailableError",
  );
  await assert.rejects(
    ledger.getSiteAiUsageForPeriod(ws, period),
    (error: Error) => error.name === "SiteAiLedgerUnavailableError",
  );
});
