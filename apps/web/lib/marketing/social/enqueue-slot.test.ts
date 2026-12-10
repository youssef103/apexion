import assert from "node:assert/strict";
import test, { mock } from "node:test";

// The real enqueue handler and the real slot assignment, over an in-memory
// store; every unrelated dependency is a no-op stub.
type Post = { id: string; accountId: string; categoryId: string | null; status: string; scheduledAt: string | null; queued: boolean };
const store: {
  accounts: Record<string, { id: string; platform: string; status: string }>;
  slots: { categoryId: string; accountId: string | null; weekday: number; minuteOfDay: number }[];
  posts: Post[];
} = { accounts: {}, slots: [], posts: [] };
const noop = async () => null;
const stub = (list: string[]) => Object.fromEntries(list.map((name) => [name, noop]));
mock.module("@systemcraft/db", {
  namedExports: {
    ...stub([
      "claimDueSocialPosts",
      "claimDueSocialRssFeeds",
      "createSocialAccount",
      "createSocialCategory",
      "createSocialInvite",
      "createSocialRssFeed",
      "deleteSocialCategory",
      "deleteSocialRssFeed",
      "endRecurringSeries",
      "getSocialAccountTokens",
      "getSocialPostAttempts",
      "getWorkspaceFeatures",
      "insertRecurringOccurrence",
      "listQueuedCategoryPosts",
      "listRecentPublishedPostRefs",
      "listRecurringSeriesHeads",
      "listSocialAccounts",
      "listSocialCategories",
      "listSocialInvites",
      "listSocialMetrics",
      "listSocialPosts",
      "listSocialRssFeeds",
      "markSocialAccountError",
      "markSocialPostResult",
      "markSocialQueueAttempted",
      "patchSocialRssFeed",
      "recordSocialMetric",
      "releaseSocialPostForRetry",
      "releaseSocialRssItem",
      "replaceSocialQueueSlots",
      "reserveSocialRssItem",
      "revokeSocialInvite",
      "setSocialAccountTokens",
      "setSocialPostApproval",
      "sweepStaleSocialPosts",
    ]),
    SOCIAL_MAX_PUBLISH_ATTEMPTS: 5,
    getWorkspace: async () => ({ timeZone: "UTC" }),
    getSocialAccount: async (_w: string, id: string) => store.accounts[id] ?? null,
    createSocialPost: async (_w: string, input: { accountId: string; categoryId: string; status: string; queued: boolean }) => {
      const post: Post = { id: `p${store.posts.length + 1}`, accountId: input.accountId, categoryId: input.categoryId, status: input.status, scheduledAt: null, queued: input.queued };
      store.posts.push(post);
      return { ...post };
    },
    getSocialPostById: async (_w: string, id: string) => {
      const post = store.posts.find((p) => p.id === id);
      return post ? { ...post } : null;
    },
    listSocialQueueSlots: async () => store.slots,
    listScheduledTimes: async (_w: string, accountId: string) =>
      store.posts.filter((p) => p.accountId === accountId && p.scheduledAt).map((p) => p.scheduledAt as string),
    scheduleQueuedSocialPost: async (_w: string, id: string, at: string) => {
      const post = store.posts.find((p) => p.id === id && p.status === "draft" && p.queued && !p.scheduledAt);
      if (!post) return false;
      Object.assign(post, { status: "scheduled", scheduledAt: at, queued: false });
      return true;
    },
  },
});
mock.module("../../crypto/secrets", { namedExports: stub(["decryptSecret", "encryptSecret"]) });
mock.module("../connectors/registry", { namedExports: stub(["CREDENTIAL_KIND", "resolveConnectorAuth"]) });
mock.module("../connectors/social/bluesky", { namedExports: stub(["createBlueskySession", "refreshBlueskySession"]) });
mock.module("../connectors/social/oauth", { namedExports: stub(["canRefreshSocialAuth", "hashOAuthState", "renewSocialAuth", "saveAccountTokens", "startSocialOAuth"]) });
mock.module("../connectors/social/registry", { namedExports: stub(["getSocialConnectorForAuth", "socialCapabilitiesFor"]) });
mock.module("../connectors/types", { namedExports: stub(["asRecord"]) });
mock.module("./safe-fetch", { namedExports: stub(["assertPublicUrl", "safeFetchText"]) });
mock.module("./csv", { namedExports: stub(["readImportRows"]) });
mock.module("../../orpc/feature-guard", {
  namedExports: { assertFeature: () => {}, assertLocationFeature: () => {}, assertSocialIntegration: () => {}, socialIntegrationEnabled: () => true },
});
mock.module("../connectors/social/providers", {
  namedExports: { socialProvider: () => null, socialProviderStatuses: () => [] },
});
// Any `ownerProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy({}, { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) });
mock.module("../../orpc/procedures", { namedExports: { ownerProcedure: chain } });

const { postsExtra } = await import("../../orpc/handlers/marketing/social-extra.ts");
const enqueue = postsExtra.enqueue as unknown as (args: { context: unknown; input: unknown }) => Promise<Post[]>;
const context = { workspaceId: "w", workspaceFeatures: {} };

test("enqueue gives each queued post its next free slot right away", async () => {
  store.accounts = {
    a1: { id: "a1", platform: "x", status: "connected" },
    a2: { id: "a2", platform: "x", status: "connected" },
  };
  // Every day at 09:00 for any account, so a slot is always within a day.
  store.slots = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ categoryId: "c1", accountId: null, weekday, minuteOfDay: 540 }));
  store.posts = [];
  const first = await enqueue({ context, input: { categoryId: "c1", accountIds: ["a1", "a2"], content: "Hi", mediaUrls: [] } });
  assert.equal(first.length, 2);
  for (const post of first) {
    assert.equal(post.status, "scheduled");
    assert.match(post.scheduledAt ?? "", /T09:00:00Z$/);
  }
  // A second post for the same account takes the following slot, not the same one.
  const [second] = await enqueue({ context, input: { categoryId: "c1", accountIds: ["a1"], content: "Again", mediaUrls: [] } });
  assert.equal(second!.status, "scheduled");
  assert.notEqual(second!.scheduledAt, first[0]!.scheduledAt);
  assert.ok(Date.parse(second!.scheduledAt!) > Date.parse(first[0]!.scheduledAt!));
});

test("without a usable slot the post stays a queued draft for the tick", async () => {
  store.accounts = {
    a1: { id: "a1", platform: "x", status: "connected" },
    off: { id: "off", platform: "x", status: "disconnected" },
  };
  store.slots = [{ categoryId: "c1", accountId: "someone-else", weekday: 1, minuteOfDay: 540 }];
  store.posts = [];
  const [post] = await enqueue({ context, input: { categoryId: "c1", accountIds: ["a1"], content: "Hi", mediaUrls: [] } });
  assert.equal(post!.status, "draft");
  assert.equal(post!.scheduledAt, null);
  assert.equal(post!.queued, true);

  store.slots = [{ categoryId: "c1", accountId: null, weekday: 1, minuteOfDay: 540 }];
  const [disconnected] = await enqueue({ context, input: { categoryId: "c1", accountIds: ["off"], content: "Hi", mediaUrls: [] } });
  assert.equal(disconnected!.status, "draft");
});
