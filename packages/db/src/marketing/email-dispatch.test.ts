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

/*
 * The SQL shape of the email send tick's claims: what makes two overlapping
 * ticks safe is in these statements, so they are pinned here.
 */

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
const created: Record<string, unknown>[] = [];
const orm = {
  MarketingEmailCampaign: { select: () => ({ create: async (data: Record<string, unknown>) => { created.push(data); return { id: "child-1" }; } }) },
};
const db = {
  raw,
  runtime: () => ({ query }),
  orm: { public: orm },
  transaction: async <T>(fn: (tx: { query: typeof query; orm: { public: typeof orm } }) => Promise<T>) =>
    fn({ query, orm: { public: orm } }),
};
mock.module("../client.ts", { namedExports: { getDb: () => db } });
const dispatch = await import("./email-dispatch.ts");

const reset = () => { plans.length = 0; queryRows = []; created.length = 0; };

const dispatchRow = {
  id: "d1", workspace_id: "w1", campaign_id: "c1", mode: "batch", channel: "mailbox", mailbox_id: "m1",
  phase: "active", audience: ["k1"], state: { batch: 1 }, next_run_at: "2026-12-10 10:00:00+00",
  claim_token: "tok-1", resend_state: "none", resend_due_at: null, last_error: null,
};

test("dispatch claims are SKIP LOCKED with a fresh token and a lease, honouring the feature switch", async () => {
  reset();
  queryRows = [[dispatchRow]];
  const [claimed] = await dispatch.claimDueEmailDispatches(3, 120);
  assert.equal(claimed?.claimToken, "tok-1");
  assert.equal(claimed?.nextRunAt, "2026-12-10T10:00:00.000Z");
  assert.deepEqual(claimed?.audience, ["k1"]);
  const text = plans[0]!.text;
  assert.match(text, /SET claim_token = gen_random_uuid\(\), claimed_until = clock_timestamp\(\) \+ make_interval/);
  assert.match(text, /FOR UPDATE OF s SKIP LOCKED/);
  assert.match(text, /s\.claimed_until IS NULL OR s\.claimed_until < clock_timestamp\(\)/);
  assert.match(text, /COALESCE\(f\.marketing_emails, true\)/);
  assert.doesNotMatch(text, /'paused'|'done'/);
  queryRows = [[]];
  await dispatch.claimDueEmailResends(5, 120);
  assert.match(plans[1]!.text, /s\.resend_state = 'pending' AND s\.phase = 'done'/);
});

test("release is fenced on the claim token and keeps an owner's pause", async () => {
  reset();
  queryRows = [[]];
  const ok = await dispatch.releaseEmailDispatch("d1", "tok-1", {
    phase: "active", nextRunAt: null, state: {}, lastError: null, resendState: "none", resendDueAt: null,
  });
  assert.equal(ok, false);
  assert.match(plans[0]!.text, /WHERE id = \?::uuid AND claim_token = \?::uuid/);
  assert.match(plans[0]!.text, /CASE WHEN phase = 'paused' AND \?::boolean THEN 'paused'/);
  assert.ok(plans[0]!.values.includes("t"));
  queryRows = [[{ id: "d1" }]];
  await dispatch.releaseEmailDispatch("d1", "tok-1", {
    phase: "done", nextRunAt: null, state: {}, lastError: null, resendState: "none", resendDueAt: null,
  });
  // A finished run is written even over a pause.
  assert.ok(plans[1]!.values.includes("f"));
});

test("ledger rows: claimed with one token, results only on that claim, dead claims become unknown", async () => {
  reset();
  queryRows = [[{ id: "s1", contact_id: "k1", email: "a@x.test", cohort: "main", variant_label: null }], [], [{ id: "s9" }]];
  const [row] = await dispatch.claimEmailSends("c1", { round: 0, cohort: null, limit: 10 });
  assert.ok(row?.claimToken);
  assert.match(plans[0]!.text, /SET status = 'claimed', claim_token = \?::uuid/);
  assert.match(plans[0]!.text, /status = 'pending' AND due_at <= now\(\)/);
  assert.match(plans[0]!.text, /FOR UPDATE SKIP LOCKED/);
  assert.equal(await dispatch.finishEmailSend("s1", row!.claimToken, { status: "sent", providerMessageId: "m" }), false);
  assert.match(plans[1]!.text, /WHERE id = \?::uuid AND claim_token = \?::uuid AND status = 'claimed'/);
  assert.equal(await dispatch.sweepStaleEmailSends(15), 1);
  assert.match(plans[2]!.text, /SET status = 'unknown'.*WHERE status = 'claimed' AND claimed_at < now\(\)/);
});

test("ledger inserts are idempotent per campaign, round and address", async () => {
  reset();
  queryRows = [[{ id: "s1" }]];
  const inserted = await dispatch.insertEmailSends("w1", "c1", 1, [
    { email: " A@X.test ", contactId: "k1", cohort: "main", variantLabel: null, status: "pending", dueAt: "2026-12-10T10:00:00.000Z" },
  ]);
  assert.equal(inserted, 1);
  assert.match(plans[0]!.text, /ON CONFLICT \(campaign_id, round, email\) DO NOTHING/);
  const payload = JSON.parse(plans[0]!.values.find((v) => typeof v === "string" && v.startsWith("[")) as string);
  assert.equal(payload[0].email, "a@x.test");
});

test("an RSS item is claimed by inserting its guid; a seen guid creates nothing", async () => {
  reset();
  queryRows = [[]];
  const input = {
    parentCampaignId: "c1", itemGuid: "g1", name: "n", subject: "s", html: "<p/>", text: null, previewText: null,
    senderName: null, senderEmail: null, folderId: null, channel: "brevo", mailboxId: null, sends: [],
  };
  assert.equal(await dispatch.createEmailRssItemCampaign("w1", input), null);
  assert.match(plans[0]!.text, /ON CONFLICT \(campaign_id, item_guid\) DO NOTHING/);
  assert.equal(created.length, 0);
  queryRows = [[{ id: "r1" }], [{ id: "d2" }], [{ id: "r1" }]];
  assert.equal(await dispatch.createEmailRssItemCampaign("w1", input), "child-1");
  assert.equal(created[0]?.["status"], "scheduled");
});

test("activation refuses a campaign that isn't a draft or is already sending", async () => {
  reset();
  queryRows = [[{ status: "sending" }]];
  const input = {
    campaignId: "c1", mode: "batch" as const, channel: "mailbox", mailboxId: "m1", audience: ["k1"], phase: "active" as const,
    nextRunAt: "2026-12-10T10:00:00.000Z", state: {}, sends: [], seenGuids: [],
  };
  await assert.rejects(dispatch.activateEmailDispatch("w1", input), dispatch.MarketingEmailDispatchConflictError);
  assert.match(plans[0]!.text, /FOR UPDATE/);
  reset();
  queryRows = [[{ status: "draft" }], [{ phase: "active", mode: "batch" }]];
  await assert.rejects(dispatch.activateEmailDispatch("w1", input), /already sending/);
});
