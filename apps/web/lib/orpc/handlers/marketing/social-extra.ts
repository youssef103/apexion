import "server-only";
import crypto from "node:crypto";
import {
  createSocialAccount,
  createSocialCategory,
  createSocialInvite,
  createSocialPost,
  createSocialRssFeed,
  deleteSocialCategory,
  deleteSocialRssFeed,
  getSocialAccount,
  getSocialPostById,
  getWorkspace,
  listSocialAccounts,
  listSocialCategories,
  listSocialInvites,
  listSocialMetrics,
  listSocialPosts,
  listSocialQueueSlots,
  listSocialRssFeeds,
  patchSocialRssFeed,
  replaceSocialQueueSlots,
  revokeSocialInvite,
  setSocialPostApproval,
  type MarketingSocialAccountRecord,
  type WorkspaceFeaturesRecord,
} from "@systemcraft/db";
import { assertFeature, assertSocialIntegration, socialIntegrationEnabled, assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { createBlueskySession } from "@/lib/marketing/connectors/social/bluesky";
import { hashOAuthState, saveAccountTokens, startSocialOAuth } from "@/lib/marketing/connectors/social/oauth";
import { socialProvider, socialProviderStatuses } from "@/lib/marketing/connectors/social/providers";
import { socialCapabilitiesFor } from "@/lib/marketing/connectors/social/registry";
import { readImportRows } from "@/lib/marketing/social/csv";
import { assignQueueSlot } from "@/lib/marketing/social/runtime";
import { assertPublicUrl } from "@/lib/marketing/social/safe-fetch";

const FLAG = "socialPlanner";
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function appOrigin(): string {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  return origin;
}

/** Composer rules per network, enforced server-side so API callers can't bypass them. */
export function assertPostFits(
  platform: string,
  content: string,
  mediaUrls: readonly string[],
): void {
  const def = socialProvider(platform);
  if (!def) return;
  if (content.length > def.maxContentLength) {
    throw new Error(`${platform} allows at most ${def.maxContentLength} characters.`);
  }
  if (def.requiresMedia && mediaUrls.length === 0) {
    throw new Error(`${platform} posts need an image or video.`);
  }
  if (mediaUrls.length > def.maxMedia) {
    throw new Error(`${platform} allows at most ${def.maxMedia} media items.`);
  }
}

async function loadAccounts(workspaceId: string, ids: readonly string[], features: WorkspaceFeaturesRecord) {
  const found: MarketingSocialAccountRecord[] = [];
  for (const id of ids) {
    const account = await getSocialAccount(workspaceId, id);
    if (!account) throw new Error("One of the selected accounts doesn't exist.");
    assertSocialIntegration(features, account.platform);
    found.push(account);
  }
  return found;
}

export const providers = ownerProcedure.marketing.socialPlanner.providers.handler(
  ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return socialProviderStatuses().filter((provider) => socialIntegrationEnabled(context.workspaceFeatures, provider.platform));
  },
);

export const oauth = {
  start: ownerProcedure.marketing.socialPlanner.oauth.start.handler(
    async ({ context, input }) => {
      assertSocialIntegration(context.workspaceFeatures, input.platform);
      const def = socialProvider(input.platform);
      if (!def) throw new Error("That network isn't supported.");
      if (def.mode === "internal") {
        // Idempotent: only create the workspace account when it is missing.
        // Real failures (database, permissions) propagate to the caller.
        const existing = await listSocialAccounts(context.workspaceId);
        const connected = existing.some(
          (account) =>
            account.platform === input.platform &&
            account.externalId === "workspace-community",
        );
        if (!connected) {
          await createSocialAccount(context.workspaceId, {
            platform: input.platform,
            externalId: "workspace-community",
            name: "Workspace community",
            capabilities: socialCapabilitiesFor(input.platform),
          });
        }
        const url = new URL("/dashboard/marketing/social-planner/accounts", appOrigin());
        url.searchParams.set("connected", input.platform);
        return { url: url.toString() };
      }
      if (def.mode !== "oauth") {
        throw new Error("This network connects with a form, not a redirect.");
      }
      const started = await startSocialOAuth({
        workspaceId: context.workspaceId,
        platform: input.platform,
      });
      // Bind the callback to this browser (login-CSRF defence).
      context.resHeaders?.append("Set-Cookie", started.bindingCookie);
      return { url: started.url };
    },
  ),
  connectBluesky: ownerProcedure.marketing.socialPlanner.oauth.connectBluesky.handler(
    async ({ context, input }) => {
      assertSocialIntegration(context.workspaceFeatures, "bluesky");
      const session = await createBlueskySession(input.identifier, input.appPassword);
      const caps = socialCapabilitiesFor("bluesky");
      await saveAccountTokens(
        context.workspaceId,
        "bluesky",
        { externalId: session.did, name: `@${session.handle}`, capabilities: caps },
        { accessToken: session.accessJwt, refreshToken: session.refreshJwt, expiresIn: 60 * 90 },
      );
      const all = await listSocialAccounts(context.workspaceId);
      const account = all.find((a) => a.platform === "bluesky" && a.externalId === session.did);
      if (!account) throw new Error("Bluesky connected, but the account wasn't saved.");
      return account;
    },
  ),
};

export const postsExtra = {
  createMany: ownerProcedure.marketing.socialPlanner.posts.createMany.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const accounts = await loadAccounts(context.workspaceId, input.accountIds, context.workspaceFeatures);
      for (const account of accounts) {
        const text = input.overrides[account.id]?.content ?? input.content;
        assertPostFits(account.platform, text, input.mediaUrls);
      }
      if (input.recurrenceRule) assertLocationFeature(context.workspaceFeatures, "socialRecurring");
      if ((input.status === "scheduled" || input.recurrenceRule) && !input.scheduledAt) {
        throw new Error("Pick a time to schedule this post.");
      }
      const groupId = crypto.randomUUID();
      const created = [];
      for (const account of accounts) {
        created.push(
          await createSocialPost(context.workspaceId, {
            accountId: account.id,
            content: input.overrides[account.id]?.content ?? input.content,
            mediaUrls: input.mediaUrls,
            status: input.status,
            scheduledAt: input.scheduledAt,
            groupId,
            categoryId: input.categoryId,
            firstComment: input.firstComment,
            timezone: input.timezone,
            recurrenceRule: input.recurrenceRule,
            approvalState: input.requireApproval ? "pending" : "none",
          }),
        );
      }
      return created;
    },
  ),
  decide: ownerProcedure.marketing.socialPlanner.posts.decide.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const state = { request: "pending", approve: "approved", reject: "rejected" } as const;
      const ok = await setSocialPostApproval(context.workspaceId, input.id, state[input.decision]);
      if (!ok) throw new Error("This post can't change approval state. Refresh and try again.");
      const post = await getSocialPostById(context.workspaceId, input.id);
      if (!post) throw new Error("This social post doesn't exist.");
      return post;
    },
  ),
  enqueue: ownerProcedure.marketing.socialPlanner.posts.enqueue.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialQueue");
      const accounts = await loadAccounts(context.workspaceId, input.accountIds, context.workspaceFeatures);
      for (const account of accounts) assertPostFits(account.platform, input.content, input.mediaUrls);
      const groupId = crypto.randomUUID();
      const slots = await listSocialQueueSlots(context.workspaceId);
      const created = [];
      for (const account of accounts) {
        const draft = await createSocialPost(context.workspaceId, {
          accountId: account.id,
          content: input.content,
          mediaUrls: input.mediaUrls,
          status: "draft",
          groupId,
          categoryId: input.categoryId,
          queued: true,
        });
        // Take the next free slot now so the composer can show it. One posted
        // in the same request is already "taken", so accounts never collide.
        // With no usable slot (or a disconnected account) the draft stays
        // queued and the tick retries it.
        const at = account.status !== "connected" ? null : await assignQueueSlot(
          { id: draft.id, workspaceId: context.workspaceId, accountId: account.id, categoryId: input.categoryId },
          slots,
        );
        created.push(at ? ((await getSocialPostById(context.workspaceId, draft.id)) ?? draft) : draft);
      }
      return created;
    },
  ),
  bulkImport: ownerProcedure.marketing.socialPlanner.posts.bulkImport.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialBulk");
      const timeZone = (await getWorkspace(context.workspaceId))?.timeZone ?? "UTC";
      const { candidates, headerError } = readImportRows(input.csv, { timeZone });
      if (headerError) throw new Error(headerError);
      const accounts = await listSocialAccounts(context.workspaceId);
      const categories = await listSocialCategories(context.workspaceId);
      const rows = [];
      let created = 0;
      for (const c of candidates) {
        let error = c.error;
        const pool = accounts.filter((a) => a.platform === c.platform && a.status === "connected" && socialIntegrationEnabled(context.workspaceFeatures, a.platform));
        const account = c.account
          ? pool.find((a) => a.name.toLowerCase() === c.account.toLowerCase() || a.externalId === c.account)
          : pool[0];
        if (!error && !account) error = `No connected ${c.platform || "matching"} account.`;
        const category = c.category
          ? categories.find((k) => k.name.toLowerCase() === c.category.toLowerCase())
          : undefined;
        if (!error && c.category && !category) error = `Unknown category "${c.category}".`;
        if (!error && account) {
          try {
            assertPostFits(account.platform, c.content, c.mediaUrls);
          } catch (e) {
            error = e instanceof Error ? e.message : "Invalid row.";
          }
        }
        if (!error && !input.dryRun && account) {
          await createSocialPost(context.workspaceId, {
            accountId: account.id,
            content: c.content,
            mediaUrls: c.mediaUrls,
            status: c.scheduledAt ? "scheduled" : "draft",
            scheduledAt: c.scheduledAt,
            categoryId: category?.id ?? null,
            // A category without a time means "next free slot"; only then is the draft queued.
            queued: !c.scheduledAt && !!category,
          });
          created++;
        }
        rows.push({
          row: c.row,
          ok: !error,
          error,
          preview: error && !c.content ? null : { platform: c.platform, scheduledAt: c.scheduledAt, content: c.content.slice(0, 120) },
        });
      }
      return { dryRun: input.dryRun, total: candidates.length, created, rows };
    },
  ),
};

export const categories = {
  list: ownerProcedure.marketing.socialPlanner.categories.list.handler(({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listSocialCategories(context.workspaceId);
  }),
  create: ownerProcedure.marketing.socialPlanner.categories.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createSocialCategory(context.workspaceId, input);
    },
  ),
  remove: ownerProcedure.marketing.socialPlanner.categories.remove.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await deleteSocialCategory(context.workspaceId, input.id))) {
        throw new Error("This category doesn't exist.");
      }
      return { success: true };
    },
  ),
  slots: ownerProcedure.marketing.socialPlanner.categories.slots.handler(({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "socialQueue");
    return listSocialQueueSlots(context.workspaceId);
  }),
  setSlots: ownerProcedure.marketing.socialPlanner.categories.setSlots.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialQueue");
      if (input.slots.some((s) => s.accountId)) {
        await loadAccounts(context.workspaceId, input.slots.flatMap((s) => (s.accountId ? [s.accountId] : [])), context.workspaceFeatures);
      }
      return replaceSocialQueueSlots(context.workspaceId, input.categoryId, input.slots);
    },
  ),
};

export const rss = {
  list: ownerProcedure.marketing.socialPlanner.rss.list.handler(({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "socialRss");
    return listSocialRssFeeds(context.workspaceId);
  }),
  create: ownerProcedure.marketing.socialPlanner.rss.create.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialRss");
      await assertPublicUrl(input.url);
      await loadAccounts(context.workspaceId, input.accountIds, context.workspaceFeatures);
      return createSocialRssFeed(context.workspaceId, input);
    },
  ),
  setActive: ownerProcedure.marketing.socialPlanner.rss.setActive.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialRss");
      await patchSocialRssFeed(context.workspaceId, input.id, { active: input.active });
      const feed = (await listSocialRssFeeds(context.workspaceId)).find((f) => f.id === input.id);
      if (!feed) throw new Error("This feed doesn't exist.");
      return feed;
    },
  ),
  remove: ownerProcedure.marketing.socialPlanner.rss.remove.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialRss");
      if (!(await deleteSocialRssFeed(context.workspaceId, input.id))) {
        throw new Error("This feed doesn't exist.");
      }
      return { success: true };
    },
  ),
};

export const invites = {
  list: ownerProcedure.marketing.socialPlanner.invites.list.handler(({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "socialInvites");
    return listSocialInvites(context.workspaceId);
  }),
  create: ownerProcedure.marketing.socialPlanner.invites.create.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialInvites");
      const token = crypto.randomBytes(24).toString("base64url");
      const invite = await createSocialInvite(context.workspaceId, {
        email: input.email,
        tokenHash: hashOAuthState(token),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
      });
      const link = new URL(`/auth/social/invite/${token}`, appOrigin()).toString();
      // No outbound email path is wired for invites yet, so the owner shares the one-time link.
      return { invite, link, emailed: false };
    },
  ),
  revoke: ownerProcedure.marketing.socialPlanner.invites.revoke.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialInvites");
      if (!(await revokeSocialInvite(context.workspaceId, input.id))) {
        throw new Error("This invite can't be revoked.");
      }
      return { success: true };
    },
  ),
};

export const analytics = {
  overview: ownerProcedure.marketing.socialPlanner.analytics.overview.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "socialAnalytics");
      const since = Date.now() - input.rangeDays * 86_400_000;
      // listSocialPosts reads the workspace's posts in one query and pages in
      // memory, so ask for the newest 2,000 at once instead of page by page.
      const posts = (await listSocialPosts(context.workspaceId, { page: 1, pageSize: 2000 })).items;
      const inRange = posts.filter((p) => Date.parse(p.createdAt) >= since);
      const accounts = await listSocialAccounts(context.workspaceId);
      const platformOf = new Map(accounts.map((a) => [a.id, a.platform]));
      const latest = new Map<string, Awaited<ReturnType<typeof listSocialMetrics>>[number]>();
      for (const metric of await listSocialMetrics(context.workspaceId)) {
        if (!latest.has(metric.postId)) latest.set(metric.postId, metric); // newest first
      }
      const ids = new Set(inRange.map((p) => p.id));
      const metrics = [...latest.values()].filter((m) => ids.has(m.postId));
      const eng = (m: (typeof metrics)[number]) => m.likes + m.comments + m.shares;
      const byPlatform = new Map<string, { platform: string; published: number; impressions: number; clicks: number; engagements: number }>();
      for (const post of inRange) {
        const platform = platformOf.get(post.accountId) ?? "unknown";
        const row = byPlatform.get(platform) ?? { platform, published: 0, impressions: 0, clicks: 0, engagements: 0 };
        if (post.status === "published") row.published++;
        const m = latest.get(post.id);
        if (m) {
          row.impressions += m.impressions;
          row.clicks += m.clicks;
          row.engagements += eng(m);
        }
        byPlatform.set(platform, row);
      }
      return {
        totals: {
          posts: inRange.length,
          published: inRange.filter((p) => p.status === "published").length,
          failed: inRange.filter((p) => p.status === "failed").length,
          impressions: metrics.reduce((n, m) => n + m.impressions, 0),
          clicks: metrics.reduce((n, m) => n + m.clicks, 0),
          engagements: metrics.reduce((n, m) => n + eng(m), 0),
        },
        metrics,
        byPlatform: [...byPlatform.values()],
      };
    },
  ),
};
