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
const replies: Record<string, unknown>[][] = [];
let simulated: { status: string; state: string; claimId: string | null; stale: boolean } | null = null;
const cleanupRow = { workspace_id: "w", campaign_id: "c", provider: "brevo", provider_campaign_id: "campaign", provider_send_attempt_id: "attempt", provider_audience_id: "list", provider_audience_kind: "list", status: "sent", scheduled_at: null };
const db = {
  raw: { sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({
    returnsRow: () => ({ build: (): Plan => ({ text: parts.join("?"), values }) }),
  }) },
  runtime: () => ({ query: async (plan: Plan) => {
    plans.push(plan);
    if (!simulated) return replies.shift() ?? [];
    const row = simulated;
    if (plan.text.includes("FROM marketing_email_campaigns WHERE")) {
      const eligible = /status\s+IN\s*\('scheduled',\s*'sent',\s*'failed'\)/i.test(plan.text) ? row.status !== "sending" : true;
      return eligible ? [cleanupRow] : [];
    }
    if (plan.text.includes("SET audience_cleanup_state = 'checking'")) {
      const eligible = /status\s+IN\s*\('scheduled',\s*'sent',\s*'failed'\)/i.test(plan.text) ? row.status !== "sending" : true;
      if (!eligible || (row.state === "checking" && !row.stale)) return [];
      row.state = "checking";
      row.claimId = String(plan.values[0]);
      row.stale = false;
      return [cleanupRow];
    }
    if (plan.text.includes("audience_cleanup_state = ?")) {
      const matchesLease = /AND\s+audience_cleanup_claim_id\s*=/i.test(plan.text) ? plan.values.includes(row.claimId) : true;
      if (!matchesLease || row.state !== "checking") return [];
      row.state = String(plan.values[0]);
      row.claimId = null;
      return [{ id: "c" }];
    }
    throw new Error("Unexpected cleanup SQL");
  } }),
  orm: { public: { MarketingEmailCampaign: { select: () => ({ where: () => ({ first: async () => campaign }) }) } } },
};
const campaign = { id: "c", workspaceId: "w", name: "n", subject: "s", html: "h", text: null, previewText: null, senderName: null, senderEmail: null, kind: "campaign", status: "sending", provider: "brevo", providerCampaignId: null, scheduledAt: null, sentAt: null, stats: null, lastError: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
mock.module("../client.ts", { namedExports: { getDb: () => db } });
const emails = await import("./emails.ts");

test("send claims use an atomic workspace-scoped guarded update", async () => {
  plans.length = 0;
  replies.push([{ id: "c" }], []);
  const input = { workspaceId: "w", campaignId: "c", provider: "brevo", attemptId: "attempt" };
  assert.equal((await emails.claimEmailCampaignSend(input))?.status, "sending");
  assert.equal(await emails.claimEmailCampaignSend(input), null);
  assert.match(plans[0]!.text, /status\s+IN\s*\('draft',\s*'failed'\)/i);
  assert.match(plans[0]!.text, /audience_cleanup_state\s+IN\s*\('none',\s*'done'\)/i);
  assert.match(plans[0]!.text, /workspace_id\s*=/i);
  assert.match(plans[0]!.text, /provider_send_attempt_id\s*<>/i);
});

test("audience and cleanup updates fence stale attempts", async () => {
  plans.length = 0;
  replies.push([], [], []);
  assert.equal(await emails.saveEmailCampaignAudience({ workspaceId: "w", campaignId: "c", attemptId: "old", audience: { id: "list", kind: "list" } }), null);
  assert.equal(await emails.claimEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "old", claimId: "lease", staleCheckingBefore: "2026-01-01T00:00:00Z" }), null);
  assert.equal(await emails.finishEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "old", claimId: "lease", outcome: "done" }), false);
  for (const plan of plans) {
    assert.match(plan.text, /provider_send_attempt_id\s*=/i);
    assert.match(plan.text, /workspace_id\s*=/i);
  }
});

test("cleanup selection includes pending and stale checking, excludes future schedules and caps at 50", async () => {
  plans.length = 0;
  replies.push([]);
  await emails.listDueEmailAudienceCleanup({ now: "2026-01-01T00:10:00Z", staleCheckingBefore: "2026-01-01T00:00:00Z", limit: 500 });
  const plan = plans[0]!;
  assert.match(plan.text, /pending/i);
  assert.match(plan.text, /checking/i);
  assert.match(plan.text, /updated_at\s*[<]=?/i);
  assert.match(plan.text, /scheduled_at\s*[<]=?/i);
  assert.ok(plan.values.includes(50));
  assert.match(plan.text, /status\s+IN\s*\('scheduled',\s*'sent',\s*'failed'\)/i);
});

test("sending campaigns cannot be listed or claimed for cleanup", async () => {
  plans.length = 0;
  simulated = { status: "sending", state: "pending", claimId: null, stale: false };
  assert.deepEqual(await emails.listDueEmailAudienceCleanup({ now: "2026-01-02T00:00:00Z", staleCheckingBefore: "2026-01-01T00:00:00Z", limit: 50 }), []);
  assert.equal(await emails.claimEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "lease", staleCheckingBefore: "2026-01-01T00:00:00Z" }), null);
  for (const plan of plans) assert.match(plan.text, /status\s+IN\s*\('scheduled',\s*'sent',\s*'failed'\)/i);
  simulated = null;
});

test("cleanup completion is fenced by its distinct lease token", async () => {
  plans.length = 0;
  simulated = { status: "sent", state: "pending", claimId: null, stale: false };
  assert.ok(await emails.claimEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "worker-a", staleCheckingBefore: "2026-01-01T00:00:00Z" }));
  simulated.stale = true;
  assert.ok(await emails.claimEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "worker-b", staleCheckingBefore: "2026-01-01T00:10:00Z" }));
  assert.equal(await emails.finishEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "worker-a", outcome: "done" }), false);
  assert.equal(simulated.state, "checking");
  assert.equal(simulated.claimId, "worker-b");
  assert.match(plans[0]!.text, /SET\s+audience_cleanup_state\s*=\s*'checking'\s*,\s*audience_cleanup_claim_id\s*=/i);
  assert.ok(plans[1]!.values.includes("worker-b"));
  assert.match(plans[2]!.text, /audience_cleanup_claim_id\s*=\s*NULL/i);
  assert.match(plans[2]!.text, /AND\s+audience_cleanup_claim_id\s*=/i);
  assert.ok(plans[2]!.values.includes("worker-a"));
  assert.equal(await emails.finishEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "worker-b", outcome: "retry" }), true);
  assert.equal(simulated.state, "pending");
  assert.equal(simulated.claimId, null);
  simulated = null;
});

test("cleanup rows preserve provider and attempt identifiers and finish reports compare-and-set results", async () => {
  plans.length = 0;
  replies.push([{
    workspace_id: "w", campaign_id: "c", provider: "brevo", provider_campaign_id: "campaign",
    provider_send_attempt_id: "attempt", provider_audience_id: "list", provider_audience_kind: "list",
    status: "scheduled", scheduled_at: "2026-01-01T00:00:00Z",
  }], [{ id: "c" }], []);
  const [row] = await emails.listDueEmailAudienceCleanup({ now: "2026-01-02T00:00:00Z", staleCheckingBefore: "2026-01-01T23:50:00Z", limit: 1 });
  assert.deepEqual(row, { workspaceId: "w", campaignId: "c", provider: "brevo", providerCampaignId: "campaign", providerSendAttemptId: "attempt", providerAudienceId: "list", providerAudienceKind: "list", status: "scheduled", scheduledAt: "2026-01-01T00:00:00Z" });
  assert.equal(await emails.finishEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "attempt", claimId: "lease", outcome: "retry" }), true);
  assert.equal(await emails.finishEmailAudienceCleanup({ workspaceId: "w", campaignId: "c", attemptId: "old", claimId: "lease", outcome: "done" }), false);
  assert.ok(plans[1]!.values.includes("pending"));
  assert.match(plans[1]!.text, /audience_cleanup_state\s*=\s*'checking'/i);
});
