import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { mock } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\.(?:ts|js|json)$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    throw error;
  }
} });

type Plan = { text: string; values: unknown[] };
const plans: Plan[] = [];
let queryRows: unknown[][] = [];
const raw = {
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({
    returnsRow: () => ({ build: (): Plan => ({ text: parts.join("?").replace(/\s+/g, " ").trim(), values }) }),
  }),
};
const query = async (plan: Plan) => {
  plans.push(plan);
  return queryRows.shift() ?? [];
};

type PostRow = Record<string, unknown>;
const stamp = (iso: string | null) => (iso === null ? null : { toString: () => iso, equals: () => false });
let stored: PostRow | null = null;
let updates: { where: Record<string, unknown>; data: Record<string, unknown> }[] = [];
let slotOps: string[] = [];
let txCount = 0;
const postRow = (over: Partial<PostRow> = {}): PostRow => ({
  id: "p1", workspaceId: "w1", accountId: "a1", content: "Hello", mediaUrls: [], status: "draft",
  scheduledAt: null, publishedAt: null, providerPostId: null, lastError: null, groupId: null,
  categoryId: null, firstComment: null, timezone: null, recurrenceRule: null, approvalState: "none",
  attempts: 0, nextAttemptAt: null, createdAt: stamp("2026-12-09T00:00:00Z"), updatedAt: stamp("2026-12-09T00:00:00Z"),
  ...over,
});
const found = new Set(["a1", "a2", "c1"]);
const orm = {
  MarketingSocialPost: { select: () => ({ where: (where: Record<string, unknown>) => ({
    first: async () => stored,
    update: async (data: Record<string, unknown>) => {
      updates.push({ where, data });
      if (where["status"] !== undefined && stored && where["status"] !== stored["status"]) return null;
      return stored ? { ...stored, ...data } : null;
    },
  }) }) },
  MarketingSocialAccount: { select: () => ({ where: ({ id }: { id: string }) => ({ first: async () => (found.has(id) ? { id } : null) }) }) },
  MarketingSocialCategory: { select: () => ({ where: ({ id }: { id: string }) => ({ first: async () => (found.has(id) ? { id } : null) }) }) },
  MarketingSocialQueueSlot: { select: () => ({
    where: () => ({ delete: async () => { slotOps.push("delete"); } }),
    create: async (data: Record<string, unknown>) => { slotOps.push(`create:${data["weekday"]}:${data["minuteOfDay"]}`); return { id: "s", ...data }; },
  }) },
};
const db = {
  raw,
  runtime: () => ({ query }),
  orm: { public: orm },
  transaction: async <T>(fn: (tx: { orm: { public: typeof orm } }) => Promise<T>) => { txCount++; return fn({ orm: { public: orm } }); },
};
mock.module("../client.ts", { namedExports: { getDb: () => db } });
const planner = await import("./social-planner.ts");
const posts = await import("./social.ts");
const errors = await import("./errors.ts");

const reset = () => { plans.length = 0; queryRows = []; stored = null; updates = []; slotOps = []; txCount = 0; };

test("claimDueSocialPosts hands back a claim token and never re-claims a stuck publishing row", async () => {
  reset();
  queryRows = [[{ id: "p1", workspace_id: "w1", claimed_at: "2026-12-09 10:00:00.123456+00" }]];
  const claimed = await planner.claimDueSocialPosts(4);
  assert.deepEqual(claimed, [{ id: "p1", workspaceId: "w1", claimToken: "2026-12-09 10:00:00.123456+00" }]);
  assert.match(plans[0]!.text, /s\.status = 'scheduled'/);
  assert.doesNotMatch(plans[0]!.text, /s\.status = 'publishing'/);
});

test("results and retries are fenced on the claim token", async () => {
  reset();
  queryRows = [[], []];
  assert.equal(await planner.markSocialPostResult("w1", "p1", "tok", { ok: false, error: "boom" }), false);
  assert.match(plans[0]!.text, /status = 'publishing' AND claimed_at = \?::timestamptz/);
  assert.ok(plans[0]!.values.includes("tok"));
  assert.equal(await planner.releaseSocialPostForRetry("w1", "p1", "tok", 2, "later"), false);
  assert.match(plans[1]!.text, /status = 'publishing' AND claimed_at = \?::timestamptz/);
  queryRows = [[{ id: "p1" }]];
  assert.equal(await planner.markSocialPostResult("w1", "p1", "tok", { ok: true, providerPostId: "x" }), true);
  // A success is recorded even after the sweep failed the post, but never twice.
  assert.match(plans[2]!.text, /provider_post_id IS NULL AND published_at IS NULL/);
  assert.match(plans[2]!.text, /OR status = 'failed'/);
});

test("sweepStaleSocialPosts fails stale publishing rows instead of re-running them", async () => {
  reset();
  queryRows = [[{ id: "a" }], [{ id: "b" }, { id: "c" }], []];
  assert.deepEqual(await planner.sweepStaleSocialPosts(), { recovered: 1, failed: 2, exhausted: 0 });
  assert.match(plans[0]!.text, /SET status = 'published'.*provider_post_id IS NOT NULL/);
  assert.match(plans[1]!.text, /SET status = 'failed'.*provider_post_id IS NULL/);
  assert.match(plans[1]!.values.find((v) => typeof v === "string" && v.includes("may already be live")) as string, /Check the network/);
  assert.match(plans[2]!.text, /attempts >= \?::int/);
});

test("recurring occurrences are inserted idempotently and only series heads are listed", async () => {
  reset();
  queryRows = [[]];
  const head = {
    id: "p1", workspaceId: "w1", accountId: "a1", content: "Hi", mediaUrls: ["https://x.test/a.png"],
    recurrenceRule: "FREQ=DAILY", timezone: null, firstComment: null, categoryId: null, groupId: null,
    approvalState: "none" as const, scheduledAt: "2026-12-09 10:00:00+00", seriesId: "root", anchorAt: "2026-12-07 10:00:00+00",
  };
  assert.equal(await planner.insertRecurringOccurrence(head, "2026-12-10T10:00:00Z"), false);
  assert.match(plans[0]!.text, /ON CONFLICT \(series_id, scheduled_at\) WHERE series_id IS NOT NULL DO NOTHING/);
  await planner.listRecurringSeriesHeads(10);
  assert.match(plans[1]!.text, /DISTINCT ON \(COALESCE\(x\.series_id, x\.id\)\)/);
  assert.match(plans[1]!.text, /p\.status = 'published'/);
});

test("queued listing only returns placeable, explicitly queued drafts with per-workspace fairness", async () => {
  reset();
  await planner.listQueuedCategoryPosts(25, 5);
  const text = plans[0]!.text;
  assert.match(text, /p\.queued/);
  assert.match(text, /EXISTS \( SELECT 1 FROM marketing_social_queue_slots sl/);
  assert.match(text, /PARTITION BY p\.workspace_id ORDER BY p\.queue_attempted_at ASC NULLS FIRST/);
  assert.match(text, /a\.status = 'connected'/);
});

test("metrics keep one snapshot per post and the list is capped", async () => {
  reset();
  await planner.recordSocialMetric("w1", "p1", { impressions: 1, clicks: 0, likes: 0, comments: 0, shares: 0 });
  assert.match(plans[0]!.text, /WITH removed AS \( DELETE FROM marketing_social_metrics.*INSERT INTO marketing_social_metrics/);
  await planner.listSocialMetrics("w1");
  assert.match(plans[1]!.text, /DISTINCT ON \(post_id\)/);
  assert.match(plans[1]!.text, /LIMIT \?::int/);
  await planner.listRecentPublishedPostRefs(10, 60);
  assert.match(plans[2]!.text, /m\.fetched_at < now\(\) - make_interval/);
  assert.match(plans[2]!.text, /ORDER BY m\.fetched_at ASC NULLS FIRST/);
});

test("RSS feeds are claimed atomically and items reserved once per account", async () => {
  reset();
  queryRows = [[{ id: "f1", workspace_id: "w1", url: "https://x.test/rss", account_ids: ["a1"], template: "{{title}}", last_item_guid: null }], [{ id: "i1" }], []];
  const feeds = await planner.claimDueSocialRssFeeds(5, 15);
  assert.deepEqual(feeds[0]!.accountIds, ["a1"]);
  assert.match(plans[0]!.text, /SET last_checked_at = now\(\).*FOR UPDATE SKIP LOCKED/);
  assert.equal(await planner.reserveSocialRssItem("f1", "a1", "g1"), true);
  assert.equal(await planner.reserveSocialRssItem("f1", "a1", "g1"), false);
  assert.match(plans[1]!.text, /ON CONFLICT \(feed_id, item_guid, account_id\) DO NOTHING/);
});

test("replaceSocialQueueSlots validates, de-duplicates and runs in one transaction", async () => {
  reset();
  await assert.rejects(planner.replaceSocialQueueSlots("w1", "c1", [{ weekday: 7, minuteOfDay: 0 }]), RangeError);
  await assert.rejects(planner.replaceSocialQueueSlots("w1", "c1", [{ weekday: 1, minuteOfDay: 1440 }]), RangeError);
  assert.equal(txCount, 0);
  const result = await planner.replaceSocialQueueSlots("w1", "c1", [
    { weekday: 1, minuteOfDay: 540 }, { weekday: 1, minuteOfDay: 540 }, { weekday: 3, minuteOfDay: 600 },
  ]);
  assert.equal(txCount, 1);
  assert.deepEqual(slotOps, ["delete", "create:1:540", "create:3:600"]);
  assert.equal(result.length, 2);
});

test("updateSocialPost only edits unpublished posts and fences the write on the status it checked", async () => {
  reset();
  stored = postRow({ status: "published", providerPostId: "x" });
  await assert.rejects(posts.updateSocialPost("w1", "p1", { content: "new" }), errors.MarketingSocialPostNotEditableError);
  stored = postRow({ status: "publishing" });
  await assert.rejects(posts.updateSocialPost("w1", "p1", { content: "new" }), errors.MarketingSocialPostNotEditableError);
  stored = null;
  assert.equal(await posts.updateSocialPost("w1", "missing", { content: "x" }), null);
  stored = postRow({ status: "draft" });
  await posts.updateSocialPost("w1", "p1", { content: "edited" });
  assert.equal(updates.at(-1)!.where["status"], "draft");
});

test("a partial update only writes the fields that were sent", async () => {
  reset();
  stored = postRow({ status: "scheduled", scheduledAt: "2026-12-12T09:00:00Z", mediaUrls: ["https://x.test/a.png"] });
  await posts.updateSocialPost("w1", "p1", { firstComment: "first!" });
  assert.deepEqual(Object.keys(updates.at(-1)!.data), ["firstComment"]);
});

test("moving a post to scheduled clears retry state, and a failed retry budget is not inherited", async () => {
  reset();
  stored = postRow({ status: "failed", attempts: 5, lastError: "boom" });
  await posts.updateSocialPost("w1", "p1", { status: "scheduled", scheduledAt: "2026-12-12T09:00:00Z" });
  const data = updates.at(-1)!.data;
  assert.equal(data["attempts"], 0);
  assert.equal(data["nextAttemptAt"], null);
  assert.equal(data["claimedAt"], null);
  assert.equal(data["lastError"], null);
  await assert.rejects(posts.updateSocialPost("w1", "p1", { status: "scheduled", scheduledAt: null }), /Pick a time/);
});

test("editing an approved post's content sends it back to review", async () => {
  reset();
  stored = postRow({ status: "scheduled", scheduledAt: "2026-12-12T09:00:00Z", approvalState: "approved" });
  await posts.updateSocialPost("w1", "p1", { content: "changed" });
  assert.equal(updates.at(-1)!.data["approvalState"], "pending");
  await posts.updateSocialPost("w1", "p1", { content: "Hello" }); // unchanged text keeps approval
  assert.equal("approvalState" in updates.at(-1)!.data, false);
});

test("foreign ids and account moves after publish are rejected", async () => {
  reset();
  stored = postRow({ status: "draft" });
  await assert.rejects(posts.updateSocialPost("w1", "p1", { accountId: "other-workspace" }), errors.MarketingSocialAccountNotFoundError);
  await assert.rejects(posts.updateSocialPost("w1", "p1", { categoryId: "other-workspace" }), errors.MarketingSocialCategoryNotFoundError);
  await assert.rejects(
    posts.createSocialPost("w1", { accountId: "a1", content: "x", mediaUrls: [], status: "draft", categoryId: "other-workspace" }),
    errors.MarketingSocialCategoryNotFoundError,
  );
  stored = postRow({ status: "failed", providerPostId: "abc" });
  await assert.rejects(posts.updateSocialPost("w1", "p1", { accountId: "a2" }), /another account/);
});
