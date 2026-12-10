import "server-only";
import {
  claimDueSocialPosts,
  createSocialPost,
  getSocialAccount,
  getSocialAccountTokens,
  getSocialPostAttempts,
  getSocialPostById,
  getWorkspace,
  getWorkspaceFeatures,
  claimDueSocialRssFeeds,
  endRecurringSeries,
  insertRecurringOccurrence,
  listQueuedCategoryPosts,
  listRecentPublishedPostRefs,
  listRecurringSeriesHeads,
  listScheduledTimes,
  listSocialQueueSlots,
  markSocialAccountError,
  markSocialPostResult,
  markSocialQueueAttempted,
  patchSocialRssFeed,
  recordSocialMetric,
  releaseSocialPostForRetry,
  releaseSocialRssItem,
  reserveSocialRssItem,
  scheduleQueuedSocialPost,
  setSocialAccountTokens,
  SOCIAL_MAX_PUBLISH_ATTEMPTS,
  sweepStaleSocialPosts,
  type MarketingSocialAccountRecord,
} from "@systemcraft/db";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "@/lib/marketing/connectors/registry";
import { refreshBlueskySession } from "@/lib/marketing/connectors/social/bluesky";
import { canRefreshSocialAuth, renewSocialAuth } from "@/lib/marketing/connectors/social/oauth";
import { socialProvider } from "@/lib/marketing/connectors/social/providers";
import { getSocialConnectorForAuth } from "@/lib/marketing/connectors/social/registry";
import { asRecord, type ConnectorAuth, type SocialConnector } from "@/lib/marketing/connectors/types";
import { socialIntegrationEnabled } from "@/lib/orpc/feature-guard";
import { parseDbTimestamp } from "./db-time";
import { classifyPublishError, RECONNECT_MESSAGE, UNCERTAIN_SUFFIX } from "./publish-errors";
import { nextOccurrence } from "./rrule";
import { nextQueueSlot } from "./queue";
import { newItemsSince, parseFeed, renderTemplate } from "./rss";
import { safeFetchText } from "./safe-fetch";

const REFRESH_WINDOW_MS = 5 * 60 * 1000;

export type PublishOutcome =
  | { status: "published"; providerPostId: string | null }
  | { status: "retry"; error: string }
  | { status: "failed"; error: string }
  | { status: "skipped"; reason: string };

type Resolved = { auth: ConnectorAuth; connector: SocialConnector };

/** Per-account tokens first; the workspace-wide credential remains a fallback for older accounts. */
async function resolveAccountAuth(
  workspaceId: string,
  account: MarketingSocialAccountRecord,
  now = Date.now(),
): Promise<Resolved | null> {
  const stored = await getSocialAccountTokens(workspaceId, account.id);
  let auth: ConnectorAuth | null = null;
  if (stored) {
    try {
      const tokens = asRecord(
        JSON.parse(decryptSecret(stored.encryptedTokens, stored.tokenIv, stored.tokenTag)) as unknown,
      );
      const accessToken = tokens["accessToken"];
      if (typeof accessToken === "string" && accessToken) {
        auth = { accessToken, accountId: account.externalId };
        if (typeof tokens["refreshToken"] === "string") auth.refreshToken = tokens["refreshToken"];
      }
    } catch {
      auth = null;
    }
    const expiresAt = stored.tokenExpiresAt ? Date.parse(stored.tokenExpiresAt) : null;
    if (auth && canRefreshSocialAuth(account.platform, auth) && expiresAt !== null && expiresAt - now < REFRESH_WINDOW_MS) {
      auth = await refreshAccountAuth(workspaceId, account, auth);
    }
  } else {
    auth = await resolveConnectorAuth(workspaceId, account.platform, CREDENTIAL_KIND.social);
  }
  if (account.platform === "community") auth = { accessToken: "internal" };
  if (!auth) return null;
  return { auth, connector: getSocialConnectorForAuth(account.platform, auth) };
}

async function refreshAccountAuth(
  workspaceId: string,
  account: MarketingSocialAccountRecord,
  auth: ConnectorAuth,
): Promise<ConnectorAuth | null> {
  if (!canRefreshSocialAuth(account.platform, auth)) return auth;
  try {
    const next =
      account.platform === "bluesky" && auth.refreshToken
        ? await refreshBlueskySession(auth.refreshToken)
        : await renewSocialAuth(account.platform, auth);
    const encrypted = encryptSecret(
      JSON.stringify({
        accessToken: next.accessToken,
        ...((next.refreshToken ?? auth.refreshToken)
          ? { refreshToken: next.refreshToken ?? auth.refreshToken }
          : {}),
        accountId: account.externalId,
      }),
    );
    await setSocialAccountTokens(workspaceId, account.id, {
      encryptedTokens: encrypted.ciphertext,
      tokenIv: encrypted.iv,
      tokenTag: encrypted.tag,
      tokenExpiresAt: next.expiresIn
        ? new Date(Date.now() + next.expiresIn * 1000).toISOString()
        : null,
    });
    const refreshToken = next.refreshToken ?? auth.refreshToken;
    return {
      accessToken: next.accessToken,
      ...(refreshToken ? { refreshToken } : {}),
      accountId: account.externalId,
    };
  } catch {
    await markSocialAccountError(workspaceId, account.id, RECONNECT_MESSAGE);
    return null;
  }
}

/**
 * Publishes one post that the caller has already claimed (status
 * `publishing`, identified by `claimToken`) and records the result: success,
 * retry with backoff, or a final failure. Only the claim holder can record a
 * failure or retry, so a slow worker can't overwrite a newer state. Auth
 * failures stop retries and flag the account. A failure where the request may
 * have reached the network (timeout, reset) is final, never retried, because
 * retrying could post twice.
 */
export async function runClaimedPost(
  workspaceId: string,
  postId: string,
  claimToken: string,
): Promise<PublishOutcome> {
  const fail = async (error: string): Promise<PublishOutcome> => {
    await markSocialPostResult(workspaceId, postId, claimToken, { ok: false, error });
    return { status: "failed", error };
  };
  const post = await getSocialPostById(workspaceId, postId);
  if (!post) return { status: "skipped", reason: "missing" };
  const account = await getSocialAccount(workspaceId, post.accountId);
  if (!account) return fail("The account was removed.");
  if (account.status !== "connected") return fail(RECONNECT_MESSAGE);
  if (!socialIntegrationEnabled(await getWorkspaceFeatures(workspaceId), account.platform)) {
    const error = "This social integration is disabled in agency settings.";
    const attempts = await getSocialPostAttempts(workspaceId, postId);
    await releaseSocialPostForRetry(workspaceId, postId, claimToken, attempts, error);
    return { status: "skipped", reason: error };
  }
  const resolved = await resolveAccountAuth(workspaceId, account);
  if (!resolved || resolved.connector.simulated) return fail(RECONNECT_MESSAGE);
  const limits = socialProvider(account.platform);
  if (limits && post.content.length > limits.maxContentLength) {
    return fail(`This post is longer than ${account.platform} allows (${limits.maxContentLength} characters).`);
  }
  try {
    const result = await resolved.connector.publishPost({
      accountId: account.externalId,
      content: post.content,
      mediaUrls: post.mediaUrls,
      firstComment: post.firstComment,
    });
    await markSocialPostResult(workspaceId, postId, claimToken, { ok: true, providerPostId: result.providerPostId });
    return { status: "published", providerPostId: result.providerPostId };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 400) : "Publishing failed.";
    const kind = classifyPublishError(error);
    if (kind === "auth") {
      await markSocialAccountError(workspaceId, account.id, RECONNECT_MESSAGE);
      return fail(RECONNECT_MESSAGE);
    }
    if (kind === "uncertain") return fail(`${message}${UNCERTAIN_SUFFIX}`);
    const attempts = await getSocialPostAttempts(workspaceId, postId);
    if (kind === "retry" && attempts < SOCIAL_MAX_PUBLISH_ATTEMPTS) {
      await releaseSocialPostForRetry(workspaceId, postId, claimToken, attempts, message);
      return { status: "retry", error: message };
    }
    return fail(message);
  }
}

async function zoneFor(workspaceId: string, hint: string | null): Promise<string> {
  if (hint) return hint;
  return (await getWorkspace(workspaceId))?.timeZone ?? "UTC";
}

export type TickReport = {
  claimed: number;
  published: number;
  retried: number;
  failed: number;
  swept: number;
  recurring: number;
  queued: number;
  rssPosts: number;
  rssFeeds: number;
  metrics: number;
};

/** The tick route allows 60s; leave room for the response and slow upkeep. */
export const SOCIAL_TICK_BUDGET_MS = 45_000;
/** A publish can take this long (media upload + first comment), so no new batch starts inside it. */
const PUBLISH_ALLOWANCE_MS = 20_000;
const PUBLISH_BATCH = 4;

/**
 * Publishes what is due in small concurrent batches until the time budget is
 * nearly spent (never claiming more than it can finish, since a claimed post
 * that is abandoned would be failed by the sweep), then runs the cheaper
 * upkeep passes. Each part is isolated.
 */
export async function runSocialTick(
  options: { batch?: number; budgetMs?: number; now?: () => number } = {},
): Promise<TickReport> {
  const clock = options.now ?? Date.now;
  const startedAt = clock();
  const budget = options.budgetMs ?? SOCIAL_TICK_BUDGET_MS;
  const remaining = () => budget - (clock() - startedAt);
  const report: TickReport = {
    claimed: 0, published: 0, retried: 0, failed: 0, swept: 0,
    recurring: 0, queued: 0, rssPosts: 0, rssFeeds: 0, metrics: 0,
  };
  const guard = async (fn: () => Promise<number>) => {
    try {
      return await fn();
    } catch {
      return 0;
    }
  };
  report.swept = await guard(async () => {
    const swept = await sweepStaleSocialPosts();
    return swept.recovered + swept.failed + swept.exhausted;
  });
  let budgetLeft = options.batch ?? 25;
  while (budgetLeft > 0 && remaining() > PUBLISH_ALLOWANCE_MS) {
    const claimed = await claimDueSocialPosts(Math.min(PUBLISH_BATCH, budgetLeft));
    if (claimed.length === 0) break;
    budgetLeft -= claimed.length;
    report.claimed += claimed.length;
    const outcomes = await Promise.all(
      claimed.map((item) =>
        runClaimedPost(item.workspaceId, item.id, item.claimToken).catch(
          (): PublishOutcome => ({ status: "failed", error: "unexpected" }),
        ),
      ),
    );
    for (const outcome of outcomes) {
      if (outcome.status === "published") report.published++;
      else if (outcome.status === "retry") report.retried++;
      else if (outcome.status === "failed") report.failed++;
    }
  }
  if (remaining() > 5_000) report.recurring = await guard(materialiseRecurring);
  if (remaining() > 5_000) report.queued = await guard(assignQueueSlots);
  if (remaining() > 10_000) report.rssPosts = await guard(async () => (await pollRssFeeds(report)).posts);
  if (remaining() > 10_000) report.metrics = await guard(refreshMetrics);
  return report;
}

/**
 * After a recurring post publishes, schedule the next occurrence. Only the
 * newest occurrence of each series is looked at, the next time is computed from
 * the series' first occurrence (no drift), and a unique index makes a double
 * tick insert nothing. A rule that has run out ends the series.
 */
async function materialiseRecurring(): Promise<number> {
  const heads = await listRecurringSeriesHeads(50);
  let created = 0;
  for (const head of heads) {
    const zone = await zoneFor(head.workspaceId, head.timezone);
    const latest = parseDbTimestamp(head.scheduledAt);
    const now = Temporal.Now.instant();
    // Never schedule into the past after downtime: continue from whichever is later.
    const after = Temporal.Instant.compare(latest, now) > 0 ? latest : now;
    const next = nextOccurrence(head.recurrenceRule, {
      anchor: parseDbTimestamp(head.anchorAt),
      after,
      timeZone: zone,
    });
    if (!next) {
      await endRecurringSeries(head.workspaceId, head.id);
      continue;
    }
    if (await insertRecurringOccurrence(head, next.toString())) created++;
  }
  return created;
}

type QueuedPost = { id: string; workspaceId: string; accountId: string; categoryId: string };
type QueueSlots = Awaited<ReturnType<typeof listSocialQueueSlots>>;

/**
 * Gives one queued draft its category's next free slot for its account.
 * Returns the assigned instant, or null when no slot fits (no slots for the
 * account in that category, or the draft changed meanwhile): the draft then
 * stays queued and the tick retries it.
 */
export async function assignQueueSlot(
  post: QueuedPost,
  allSlots?: QueueSlots,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<string | null> {
  const all = allSlots ?? (await listSocialQueueSlots(post.workspaceId));
  const slots = all.filter(
    (s) => s.categoryId === post.categoryId && (s.accountId === null || s.accountId === post.accountId),
  );
  if (slots.length === 0) return null;
  const taken = await listScheduledTimes(post.workspaceId, post.accountId);
  const zone = await zoneFor(post.workspaceId, null);
  const at = nextQueueSlot(slots, taken, now, zone);
  if (!at) return null;
  const iso = at.toString();
  return (await scheduleQueuedSocialPost(post.workspaceId, post.id, iso)) ? iso : null;
}

/** Queued drafts take their category's next free slot; the ones that can't be placed rotate to the back. */
async function assignQueueSlots(): Promise<number> {
  const waiting = await listQueuedCategoryPosts(25, 5);
  if (waiting.length === 0) return 0;
  await markSocialQueueAttempted(waiting.map((post) => post.id));
  let assigned = 0;
  const slotCache = new Map<string, QueueSlots>();
  for (const post of waiting) {
    let all = slotCache.get(post.workspaceId);
    if (!all) {
      all = await listSocialQueueSlots(post.workspaceId);
      slotCache.set(post.workspaceId, all);
    }
    if (await assignQueueSlot(post, all)) assigned++;
  }
  return assigned;
}

const RSS_BATCH = 5;
const RSS_MIN_INTERVAL_MINUTES = 15;

async function pollRssFeeds(report: TickReport): Promise<{ posts: number }> {
  const feeds = await claimDueSocialRssFeeds(RSS_BATCH, RSS_MIN_INTERVAL_MINUTES);
  let posts = 0;
  for (const feed of feeds) {
    const features = await getWorkspaceFeatures(feed.workspaceId);
    if (!isLocationFeatureEnabled(features, "socialPlanner")) continue;
    const targets = (await Promise.all(feed.accountIds.map((id) => getSocialAccount(feed.workspaceId, id))))
      .filter((account): account is MarketingSocialAccountRecord =>
        !!account && account.status === "connected" && socialIntegrationEnabled(features, account.platform),
      );
    if (!targets.length) continue;
    report.rssFeeds++;
    try {
      const xml = await safeFetchText(feed.url);
      const items = parseFeed(xml);
      const fresh = newItemsSince(items, feed.lastItemGuid).reverse(); // oldest first
      const skipped = new Set<string>();
      for (const item of fresh) {
        for (const account of targets) {
          const provider = socialProvider(account.platform);
          // Networks that need media can't take a text-only item; say so instead of failing at publish time.
          if (provider?.requiresMedia && !item.image) {
            skipped.add(account.platform);
            continue;
          }
          if (!(await reserveSocialRssItem(feed.id, account.id, item.guid))) continue;
          try {
            await createSocialPost(feed.workspaceId, {
              accountId: account.id,
              content: renderTemplate(feed.template, item, provider?.maxContentLength ?? 280),
              mediaUrls: item.image && (provider?.maxMedia ?? 0) > 0 ? [item.image] : [],
              status: "scheduled",
              scheduledAt: Temporal.Now.instant().toString(),
            });
            posts++;
          } catch (error) {
            await releaseSocialRssItem(feed.id, account.id, item.guid);
            throw error;
          }
        }
        // Advance per item, so a failure part-way never replays what already went out.
        await patchSocialRssFeed(feed.workspaceId, feed.id, { lastItemGuid: item.guid });
      }
      await patchSocialRssFeed(feed.workspaceId, feed.id, {
        lastCheckedAt: new Date().toISOString(),
        lastItemGuid: fresh.length ? fresh[fresh.length - 1]!.guid : (items[0]?.guid ?? feed.lastItemGuid),
        lastError: skipped.size
          ? `Skipped items for ${[...skipped].join(", ")}: they need an image and the feed item has none.`
          : null,
      });
    } catch (error) {
      await patchSocialRssFeed(feed.workspaceId, feed.id, {
        lastCheckedAt: new Date().toISOString(),
        lastError: error instanceof Error ? error.message.slice(0, 300) : "Feed failed.",
      });
    }
  }
  return { posts };
}

/** Snapshots engagement for published posts whose numbers are missing or an hour old (a small batch per tick). */
async function refreshMetrics(): Promise<number> {
  const refs = await listRecentPublishedPostRefs(10, 60);
  let recorded = 0;
  for (const ref of refs) {
    const account = await getSocialAccount(ref.workspaceId, ref.accountId);
    if (!account || account.status !== "connected" || !account.capabilities.supportsInsights) continue;
    if (!socialIntegrationEnabled(await getWorkspaceFeatures(ref.workspaceId), account.platform)) continue;
    const resolved = await resolveAccountAuth(ref.workspaceId, account);
    const fetchMetrics = resolved?.connector.fetchPostMetrics;
    if (!resolved || !fetchMetrics) continue;
    try {
      const metrics = await fetchMetrics.call(resolved.connector, {
        accountId: account.externalId,
        providerPostId: ref.providerPostId,
      });
      if (metrics) {
        await recordSocialMetric(ref.workspaceId, ref.id, metrics);
        recorded++;
      }
    } catch {
      // Metrics are best-effort; the next tick retries.
    }
  }
  return recorded;
}
