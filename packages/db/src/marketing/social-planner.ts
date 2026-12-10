import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";

// ---------------------------------------------------------------------------
// Types

export const SOCIAL_MAX_PUBLISH_ATTEMPTS = 5;
/** A claim older than this with no result is treated as a crashed worker. */
export const SOCIAL_STALE_CLAIM_MINUTES = 10;

export type SocialApprovalState = "none" | "pending" | "approved" | "rejected";

export type SocialAccountTokens = {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: string | null;
};

/** `claimToken` identifies this claim; results are only accepted from the claim holder. */
export type ClaimedSocialPost = { id: string; workspaceId: string; claimToken: string };

export type SocialCategoryRecord = {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  createdAt: string;
};

export type SocialQueueSlotRecord = {
  id: string;
  workspaceId: string;
  categoryId: string;
  accountId: string | null;
  weekday: number;
  minuteOfDay: number;
};

export type SocialRssFeedRecord = {
  id: string;
  workspaceId: string;
  url: string;
  accountIds: string[];
  template: string;
  active: boolean;
  lastCheckedAt: string | null;
  lastItemGuid: string | null;
  lastError: string | null;
  createdAt: string;
};

export type SocialInviteStatus = "pending" | "used" | "expired" | "revoked";

export type SocialInviteRecord = {
  id: string;
  workspaceId: string;
  email: string;
  status: SocialInviteStatus;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
};

export type SocialMetricRecord = {
  id: string;
  workspaceId: string;
  postId: string;
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  fetchedAt: string;
};

export type SocialMetricInput = Omit<
  SocialMetricRecord,
  "id" | "workspaceId" | "postId" | "fetchedAt"
>;

type Stamp = { toString(): string };
const iso = (value: Stamp | null): string | null =>
  value ? value.toString() : null;

// ---------------------------------------------------------------------------
// Publish queue

/**
 * Atomically claims due posts. `FOR UPDATE SKIP LOCKED` means two cron
 * invocations can never claim the same row. A claimed row whose worker died
 * is NOT re-claimed (it may already have reached the network): see
 * `sweepStaleSocialPosts`, which fails it for a human to check.
 */
export async function claimDueSocialPosts(
  limit: number,
): Promise<ClaimedSocialPost[]> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_posts AS p
    SET status = 'publishing',
        claimed_at = clock_timestamp(),
        attempts = p.attempts + 1,
        updated_at = now()
    WHERE p.id IN (
      SELECT s.id
      FROM marketing_social_posts s
      WHERE s.approval_state IN ('none', 'approved')
        AND EXISTS (
          SELECT 1 FROM marketing_social_accounts a
          LEFT JOIN workspace_features f ON f.workspace_id = s.workspace_id
          WHERE a.workspace_id = s.workspace_id AND a.id = s.account_id
            AND COALESCE(f.social_planner, true)
            AND NOT (a.platform::text = ANY(COALESCE(f.disabled_social_platforms, ARRAY[]::text[])))
        )
        AND s.attempts < ${SOCIAL_MAX_PUBLISH_ATTEMPTS}::int
        AND s.status = 'scheduled'
        AND s.scheduled_at <= now()
        AND (s.next_attempt_at IS NULL OR s.next_attempt_at <= now())
      ORDER BY s.scheduled_at ASC
      LIMIT ${limit}::int
      FOR UPDATE SKIP LOCKED
    )
    RETURNING p.id AS id, p.workspace_id AS workspace_id, p.claimed_at::text AS claimed_at`
    .returnsRow({ id: "pg/uuid@1", workspace_id: "pg/uuid@1", claimed_at: "pg/text@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    claimToken: row.claimed_at,
  }));
}

/**
 * Fails what the publish path can no longer finish on its own:
 * - a `publishing` post whose claim is stale and has a provider id actually went out, so it is marked published;
 * - one without a provider id might have been posted before the worker died, so it fails with a "check the network" note instead of being retried;
 * - a scheduled post that spent every attempt is failed instead of lingering forever.
 */
export async function sweepStaleSocialPosts(): Promise<{
  recovered: number;
  failed: number;
  exhausted: number;
}> {
  const db = getDb();
  const message =
    "Publishing was interrupted and this post may already be live. Check the network before retrying.";
  const recoveredPlan = db.raw.sql`
    UPDATE marketing_social_posts
    SET status = 'published', published_at = COALESCE(published_at, now()),
        claimed_at = NULL, next_attempt_at = NULL, last_error = NULL, updated_at = now()
    WHERE status = 'publishing' AND provider_post_id IS NOT NULL
      AND claimed_at < now() - make_interval(mins => ${SOCIAL_STALE_CLAIM_MINUTES}::int)
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const failedPlan = db.raw.sql`
    UPDATE marketing_social_posts
    SET status = 'failed', claimed_at = NULL, next_attempt_at = NULL,
        last_error = ${message}::text, updated_at = now()
    WHERE status = 'publishing' AND provider_post_id IS NULL
      AND claimed_at < now() - make_interval(mins => ${SOCIAL_STALE_CLAIM_MINUTES}::int)
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const exhaustedPlan = db.raw.sql`
    UPDATE marketing_social_posts
    SET status = 'failed', next_attempt_at = NULL,
        last_error = COALESCE(last_error, 'Gave up after repeated attempts.'), updated_at = now()
    WHERE status = 'scheduled' AND attempts >= ${SOCIAL_MAX_PUBLISH_ATTEMPTS}::int
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const runtime = db.runtime();
  const [recovered, failed, exhausted] = [
    await runtime.query(recoveredPlan),
    await runtime.query(failedPlan),
    await runtime.query(exhaustedPlan),
  ];
  return { recovered: recovered.length, failed: failed.length, exhausted: exhausted.length };
}

/** Claims one post for an immediate publish; returns the claim token, or null if it can't be claimed. */
export async function claimSocialPostForManualPublish(
  workspaceId: string,
  id: string,
): Promise<string | null> {
  const plan = getDb().raw.sql`
    UPDATE marketing_social_posts
    SET status = 'publishing', claimed_at = clock_timestamp(), scheduled_at = COALESCE(scheduled_at, NOW()),
        attempts = 1, next_attempt_at = NULL, last_error = NULL, updated_at = NOW()
    WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
      AND status IN ('draft', 'scheduled', 'failed')
      AND approval_state IN ('none', 'approved')
    RETURNING claimed_at::text AS claimed_at`
    .returnsRow({ claimed_at: "pg/text@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows[0]?.claimed_at ?? null;
}

/** Exponential backoff: 1, 2, 4, 8, 16 minutes (capped at 60). */
export function socialRetryDelayMinutes(attempts: number): number {
  return Math.min(60, 2 ** Math.max(0, attempts - 1));
}

/**
 * Puts a claimed post back in the queue after a transient failure. Only the
 * claim holder may do it; returns false when the claim was lost.
 */
export async function releaseSocialPostForRetry(
  workspaceId: string,
  id: string,
  claimToken: string,
  attempts: number,
  error: string,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<boolean> {
  const nextAttemptAt = now
    .add({ minutes: socialRetryDelayMinutes(attempts) })
    .toString();
  const plan = getDb().raw.sql`
    UPDATE marketing_social_posts
    SET status = 'scheduled', claimed_at = NULL,
        next_attempt_at = ${nextAttemptAt}::timestamptz,
        last_error = ${error.slice(0, 500)}::text, updated_at = now()
    WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
      AND status = 'publishing' AND claimed_at = ${claimToken}::timestamptz
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/**
 * Records the outcome of a claimed publish. A failure is only accepted from
 * the claim holder. A success is accepted as long as nothing was recorded yet
 * (also after the sweep failed the post), because a post that really went out
 * must never be left looking unpublished. Returns false when nothing changed.
 */
export async function markSocialPostResult(
  workspaceId: string,
  id: string,
  claimToken: string,
  result:
    | { ok: true; providerPostId: string | null }
    | { ok: false; error: string },
): Promise<boolean> {
  const db = getDb();
  const plan = result.ok
    ? db.raw.sql`
        UPDATE marketing_social_posts
        SET status = 'published', published_at = now(),
            provider_post_id = NULLIF(${result.providerPostId ?? ""}::text, ''),
            claimed_at = NULL, next_attempt_at = NULL, last_error = NULL,
            queued = false, updated_at = now()
        WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
          AND provider_post_id IS NULL AND published_at IS NULL
          AND ((status = 'publishing' AND claimed_at = ${claimToken}::timestamptz) OR status = 'failed')
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build()
    : db.raw.sql`
        UPDATE marketing_social_posts
        SET status = 'failed', claimed_at = NULL, next_attempt_at = NULL,
            last_error = ${result.error.slice(0, 500)}::text, updated_at = now()
        WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
          AND status = 'publishing' AND claimed_at = ${claimToken}::timestamptz
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build();
  return (await db.runtime().query(plan)).length === 1;
}

export async function getSocialPostAttempts(
  workspaceId: string,
  id: string,
): Promise<number> {
  const row = await getDb()
    .orm.public.MarketingSocialPost.select("attempts")
    .where({ id, workspaceId })
    .first();
  return row?.attempts ?? 0;
}

export async function setSocialPostApproval(
  workspaceId: string,
  id: string,
  approvalState: SocialApprovalState,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE marketing_social_posts
    SET approval_state = ${approvalState}::text,
        status = CASE WHEN ${approvalState}::text = 'rejected' THEN 'draft' ELSE status END,
        updated_at = NOW()
    WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
      AND status IN ('draft', 'scheduled', 'failed')
      AND (
        (${approvalState}::text = 'pending' AND approval_state IN ('none', 'rejected'))
        OR (${approvalState}::text IN ('approved', 'rejected') AND approval_state = 'pending')
      )
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

// ---------------------------------------------------------------------------
// Account tokens (stored per account so one workspace can hold many pages)

export async function setSocialAccountTokens(
  workspaceId: string,
  id: string,
  tokens: SocialAccountTokens,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select("id")
    .where({ id, workspaceId })
    .update({
      encryptedTokens: tokens.encryptedTokens,
      tokenIv: tokens.tokenIv,
      tokenTag: tokens.tokenTag,
      tokenExpiresAt: tokens.tokenExpiresAt
        ? Temporal.Instant.from(tokens.tokenExpiresAt)
        : null,
      lastError: null,
      status: "connected",
    });
  return row !== null;
}

export async function getSocialAccountTokens(
  workspaceId: string,
  id: string,
): Promise<SocialAccountTokens | null> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select(
      "encryptedTokens",
      "tokenIv",
      "tokenTag",
      "tokenExpiresAt",
    )
    .where({ id, workspaceId })
    .first();
  if (!row?.encryptedTokens || !row.tokenIv || !row.tokenTag) return null;
  return {
    encryptedTokens: row.encryptedTokens,
    tokenIv: row.tokenIv,
    tokenTag: row.tokenTag,
    tokenExpiresAt: iso(row.tokenExpiresAt),
  };
}

/** Marks an account unusable (expired or revoked) with a human-readable reason. */
export async function markSocialAccountError(
  workspaceId: string,
  id: string,
  message: string,
): Promise<void> {
  await getDb()
    .orm.public.MarketingSocialAccount.select("id")
    .where({ id, workspaceId })
    .update({ status: "error", lastError: message.slice(0, 500) });
}

// ---------------------------------------------------------------------------
// Categories and queue slots

export async function listSocialCategories(
  workspaceId: string,
): Promise<SocialCategoryRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialCategory.select(
      "id",
      "workspaceId",
      "name",
      "color",
      "createdAt",
    )
    .where({ workspaceId })
    .orderBy((c) => c.name.asc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt.toString(),
  }));
}

export async function createSocialCategory(
  workspaceId: string,
  input: { name: string; color?: string | null },
): Promise<SocialCategoryRecord> {
  const row = await getDb()
    .orm.public.MarketingSocialCategory.select(
      "id",
      "workspaceId",
      "name",
      "color",
      "createdAt",
    )
    .create({
      workspaceId,
      name: asVarchar<80>(input.name),
      color: input.color ?? null,
    });
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt.toString(),
  };
}

export async function deleteSocialCategory(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialCategory.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingSocialCategory.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

export async function listSocialQueueSlots(
  workspaceId: string,
): Promise<SocialQueueSlotRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialQueueSlot.select(
      "id",
      "workspaceId",
      "categoryId",
      "accountId",
      "weekday",
      "minuteOfDay",
    )
    .where({ workspaceId })
    .all();
  return rows.map((row) => ({ ...row }));
}

/**
 * Replaces a category's slots in one transaction, so a failure part-way can't
 * leave the category empty. Slots are validated and de-duplicated first.
 */
export async function replaceSocialQueueSlots(
  workspaceId: string,
  categoryId: string,
  slots: { accountId?: string | null; weekday: number; minuteOfDay: number }[],
): Promise<SocialQueueSlotRecord[]> {
  for (const slot of slots) {
    if (!Number.isInteger(slot.weekday) || slot.weekday < 0 || slot.weekday > 6) {
      throw new RangeError("A slot's weekday must be 0 (Sunday) to 6.");
    }
    if (!Number.isInteger(slot.minuteOfDay) || slot.minuteOfDay < 0 || slot.minuteOfDay > 1439) {
      throw new RangeError("A slot's time must be between 00:00 and 23:59.");
    }
  }
  const unique = new Map<string, (typeof slots)[number]>();
  for (const slot of slots) {
    unique.set(`${slot.accountId ?? ""}:${slot.weekday}:${slot.minuteOfDay}`, slot);
  }
  return getDb().transaction(async (tx) => {
    const category = await tx.orm.public.MarketingSocialCategory.select("id")
      .where({ id: categoryId, workspaceId })
      .first();
    if (!category) return [];
    await tx.orm.public.MarketingSocialQueueSlot.select("id")
      .where({ workspaceId, categoryId })
      .delete();
    const created: SocialQueueSlotRecord[] = [];
    for (const slot of unique.values()) {
      const row = await tx.orm.public.MarketingSocialQueueSlot.select(
        "id",
        "workspaceId",
        "categoryId",
        "accountId",
        "weekday",
        "minuteOfDay",
      ).create({
        workspaceId,
        categoryId,
        accountId: slot.accountId ?? null,
        weekday: slot.weekday,
        minuteOfDay: slot.minuteOfDay,
      });
      created.push({ ...row });
    }
    return created;
  });
}

// ---------------------------------------------------------------------------
// RSS feeds

type RssRow = {
  id: string;
  workspaceId: string;
  url: string;
  accountIds: unknown;
  template: string;
  active: boolean;
  lastCheckedAt: Stamp | null;
  lastItemGuid: string | null;
  lastError: string | null;
  createdAt: Stamp;
};

const rssFields = [
  "id",
  "workspaceId",
  "url",
  "accountIds",
  "template",
  "active",
  "lastCheckedAt",
  "lastItemGuid",
  "lastError",
  "createdAt",
] as const;

function toRssRecord(row: RssRow): SocialRssFeedRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    url: row.url,
    accountIds: Array.isArray(row.accountIds)
      ? (row.accountIds as string[])
      : [],
    template: row.template,
    active: row.active,
    lastCheckedAt: iso(row.lastCheckedAt),
    lastItemGuid: row.lastItemGuid,
    lastError: row.lastError,
    createdAt: row.createdAt.toString(),
  };
}

export async function listSocialRssFeeds(
  workspaceId: string,
): Promise<SocialRssFeedRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialRssFeed.select(...rssFields)
    .where({ workspaceId })
    .all();
  return rows.map((row) => toRssRecord(row as RssRow));
}

export type ClaimedSocialRssFeed = {
  id: string;
  workspaceId: string;
  url: string;
  accountIds: string[];
  template: string;
  lastItemGuid: string | null;
};

/**
 * Claims feeds that are due by stamping `last_checked_at` in the same
 * statement that selects them, so two overlapping ticks never poll the same
 * feed. Oldest-checked first, so a slow or failing feed can't starve the rest.
 */
export async function claimDueSocialRssFeeds(
  limit: number,
  minIntervalMinutes: number,
): Promise<ClaimedSocialRssFeed[]> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_rss_feeds AS f
    SET last_checked_at = now(), updated_at = now()
    WHERE f.id IN (
      SELECT s.id FROM marketing_social_rss_feeds s
      WHERE s.active
        AND (s.last_checked_at IS NULL OR s.last_checked_at < now() - make_interval(mins => ${minIntervalMinutes}::int))
      ORDER BY s.last_checked_at ASC NULLS FIRST
      LIMIT ${limit}::int
      FOR UPDATE SKIP LOCKED
    )
    RETURNING f.id AS id, f.workspace_id AS workspace_id, f.url AS url,
              f.account_ids AS account_ids, f.template AS template,
              f.last_item_guid AS last_item_guid`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      url: "pg/text@1",
      account_ids: "pg/jsonb@1",
      template: "pg/text@1",
      last_item_guid: "pg/text@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    url: row.url,
    accountIds: Array.isArray(row.account_ids) ? (row.account_ids as string[]) : [],
    template: row.template,
    lastItemGuid: row.last_item_guid ?? null,
  }));
}

/**
 * Reserves a feed item for an account. False means it was already turned into
 * a post (or is being, by another worker), so the caller must skip it.
 */
export async function reserveSocialRssItem(
  feedId: string,
  accountId: string,
  itemGuid: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    INSERT INTO marketing_social_rss_items (id, feed_id, account_id, item_guid)
    VALUES (gen_random_uuid(), ${feedId}::uuid, ${accountId}::uuid, ${itemGuid.slice(0, 512)}::text)
    ON CONFLICT (feed_id, item_guid, account_id) DO NOTHING
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/** Releases a reservation when the post couldn't be created, so the next poll retries it. */
export async function releaseSocialRssItem(
  feedId: string,
  accountId: string,
  itemGuid: string,
): Promise<void> {
  await getDb()
    .orm.public.MarketingSocialRssItem.select("id")
    .where({ feedId, accountId, itemGuid: asVarchar<512>(itemGuid.slice(0, 512)) })
    .delete();
}

export async function createSocialRssFeed(
  workspaceId: string,
  input: { url: string; accountIds: string[]; template?: string },
): Promise<SocialRssFeedRecord> {
  const row = await getDb()
    .orm.public.MarketingSocialRssFeed.select(...rssFields)
    .create({
      workspaceId,
      url: input.url,
      accountIds: input.accountIds as JsonValue,
      ...(input.template ? { template: input.template } : {}),
    });
  return toRssRecord(row as RssRow);
}

export async function patchSocialRssFeed(
  workspaceId: string,
  id: string,
  patch: {
    active?: boolean;
    lastCheckedAt?: string;
    lastItemGuid?: string | null;
    lastError?: string | null;
  },
): Promise<void> {
  await getDb()
    .orm.public.MarketingSocialRssFeed.select("id")
    .where({ id, workspaceId })
    .update({
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      ...(patch.lastCheckedAt
        ? { lastCheckedAt: Temporal.Instant.from(patch.lastCheckedAt) }
        : {}),
      ...(patch.lastItemGuid !== undefined
        ? { lastItemGuid: patch.lastItemGuid }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
    });
}

export async function deleteSocialRssFeed(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialRssFeed.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingSocialRssFeed.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Connect invites (token is hashed by the caller; the raw token is never stored)

export async function createSocialInvite(
  workspaceId: string,
  input: { email: string; tokenHash: string; expiresAt: string },
): Promise<SocialInviteRecord> {
  const row = await getDb()
    .orm.public.MarketingSocialInvite.select(
      "id",
      "workspaceId",
      "email",
      "status",
      "expiresAt",
      "usedAt",
      "createdAt",
    )
    .create({
      workspaceId,
      email: input.email,
      tokenHash: input.tokenHash,
      expiresAt: Temporal.Instant.from(input.expiresAt),
    });
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    email: row.email,
    status: row.status,
    expiresAt: row.expiresAt.toString(),
    usedAt: iso(row.usedAt),
    createdAt: row.createdAt.toString(),
  };
}

export async function listSocialInvites(
  workspaceId: string,
): Promise<SocialInviteRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialInvite.select(
      "id",
      "workspaceId",
      "email",
      "status",
      "expiresAt",
      "usedAt",
      "createdAt",
    )
    .where({ workspaceId })
    .orderBy((i) => i.createdAt.desc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    email: row.email,
    status: row.status,
    expiresAt: row.expiresAt.toString(),
    usedAt: iso(row.usedAt),
    createdAt: row.createdAt.toString(),
  }));
}

/**
 * Single-use redemption: only a pending, unexpired invite flips to `used`,
 * and the conditional UPDATE makes a replay or race a no-op.
 */
export async function redeemSocialInvite(
  tokenHash: string,
): Promise<{ id: string; workspaceId: string } | null> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_invites
    SET status = 'used', used_at = now()
    WHERE token_hash = ${tokenHash}
      AND status = 'pending'
      AND expires_at > now()
    RETURNING id AS id, workspace_id AS workspace_id`
    .returnsRow({ id: "pg/uuid@1", workspace_id: "pg/uuid@1" })
    .build();
  const [row] = await db.runtime().query(plan);
  return row ? { id: row.id, workspaceId: row.workspace_id } : null;
}

export async function revokeSocialInvite(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialInvite.select("id")
    .where({ id, workspaceId, status: "pending" })
    .update({ status: "revoked" });
  return row !== null;
}

// ---------------------------------------------------------------------------
// OAuth state

export async function createSocialOAuthState(
  workspaceId: string,
  input: {
    platform: string;
    stateHash: string;
    expiresAt: string;
    inviteId?: string | null;
    verifier?: { ciphertext: string; iv: string; tag: string };
  },
): Promise<void> {
  await getDb()
    .orm.public.MarketingSocialOAuthState.select("id")
    .create({
      workspaceId,
      platform: asVarchar<40>(input.platform),
      stateHash: input.stateHash,
      expiresAt: Temporal.Instant.from(input.expiresAt),
      inviteId: input.inviteId ?? null,
      encryptedVerifier: input.verifier?.ciphertext ?? null,
      verifierIv: input.verifier?.iv ?? null,
      verifierTag: input.verifier?.tag ?? null,
    });
}

export type ConsumedSocialOAuthState = {
  workspaceId: string;
  platform: string;
  inviteId: string | null;
  verifier: { ciphertext: string; iv: string; tag: string } | null;
};

/** Consumes state exactly once; expired or replayed state returns null. */
export async function consumeSocialOAuthState(
  stateHash: string,
): Promise<ConsumedSocialOAuthState | null> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_oauth_states
    SET used_at = now()
    WHERE state_hash = ${stateHash}
      AND used_at IS NULL
      AND expires_at > now()
    RETURNING workspace_id AS workspace_id,
              platform AS platform,
              invite_id AS invite_id,
              encrypted_verifier AS encrypted_verifier,
              verifier_iv AS verifier_iv,
              verifier_tag AS verifier_tag`
    .returnsRow({
      workspace_id: "pg/uuid@1",
      platform: "pg/text@1",
      invite_id: "pg/uuid@1",
      encrypted_verifier: "pg/text@1",
      verifier_iv: "pg/text@1",
      verifier_tag: "pg/text@1",
    })
    .build();
  const [row] = await db.runtime().query(plan);
  if (!row) return null;
  return {
    workspaceId: row.workspace_id,
    platform: row.platform,
    inviteId: row.invite_id ?? null,
    verifier:
      row.encrypted_verifier && row.verifier_iv && row.verifier_tag
        ? {
            ciphertext: row.encrypted_verifier,
            iv: row.verifier_iv,
            tag: row.verifier_tag,
          }
        : null,
  };
}

// ---------------------------------------------------------------------------
// Metrics

/** Keeps only the latest snapshot per post: the previous one is replaced atomically. */
export async function recordSocialMetric(
  workspaceId: string,
  postId: string,
  input: SocialMetricInput,
): Promise<void> {
  const db = getDb();
  const plan = db.raw.sql`
    WITH removed AS (
      DELETE FROM marketing_social_metrics
      WHERE workspace_id = ${workspaceId}::uuid AND post_id = ${postId}::uuid
    )
    INSERT INTO marketing_social_metrics
      (id, workspace_id, post_id, impressions, clicks, likes, comments, shares, fetched_at)
    VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${postId}::uuid,
      ${input.impressions}::int, ${input.clicks}::int, ${input.likes}::int,
      ${input.comments}::int, ${input.shares}::int, now())
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  await db.runtime().query(plan);
}

/** Latest snapshot per post, newest first, capped so a big workspace can't load unbounded rows. */
export async function listSocialMetrics(
  workspaceId: string,
  limit = 1000,
): Promise<SocialMetricRecord[]> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT * FROM (
      SELECT DISTINCT ON (post_id) id AS id, workspace_id AS workspace_id, post_id AS post_id,
             impressions AS impressions, clicks AS clicks, likes AS likes,
             comments AS comments, shares AS shares, fetched_at::text AS fetched_at,
             fetched_at AS fetched_ts
      FROM marketing_social_metrics
      WHERE workspace_id = ${workspaceId}::uuid
      ORDER BY post_id, fetched_at DESC
    ) latest
    ORDER BY fetched_ts DESC
    LIMIT ${limit}::int`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      post_id: "pg/uuid@1",
      impressions: "pg/int4@1",
      clicks: "pg/int4@1",
      likes: "pg/int4@1",
      comments: "pg/int4@1",
      shares: "pg/int4@1",
      fetched_at: "pg/text@1",
      fetched_ts: "pg/timestamptz-temporal@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    postId: row.post_id,
    impressions: row.impressions,
    clicks: row.clicks,
    likes: row.likes,
    comments: row.comments,
    shares: row.shares,
    fetchedAt: row.fetched_at,
  }));
}

// ---------------------------------------------------------------------------
// Account upsert (OAuth reconnect keeps the account id and its posts)

export async function upsertSocialAccountWithTokens(
  workspaceId: string,
  input: {
    platform: string;
    externalId: string;
    name: string;
    capabilities: {
      supportsSchedule: boolean;
      supportsMedia: boolean;
      supportsInsights: boolean;
    };
    tokens: SocialAccountTokens;
  },
): Promise<string> {
  const db = getDb();
  const existing = await db.orm.public.MarketingSocialAccount.select("id")
    .where({
      workspaceId,
      platform: asVarchar<40>(input.platform),
      externalId: input.externalId,
    })
    .first();
  const tokenFields = {
    encryptedTokens: input.tokens.encryptedTokens,
    tokenIv: input.tokens.tokenIv,
    tokenTag: input.tokens.tokenTag,
    tokenExpiresAt: input.tokens.tokenExpiresAt
      ? Temporal.Instant.from(input.tokens.tokenExpiresAt)
      : null,
    lastError: null,
    status: "connected" as const,
  };
  if (existing) {
    await db.orm.public.MarketingSocialAccount.select("id")
      .where({ id: existing.id, workspaceId })
      .update({
        ...tokenFields,
        name: asVarchar<160>(input.name),
        capabilities: input.capabilities as JsonValue,
      });
    return existing.id;
  }
  const created = await db.orm.public.MarketingSocialAccount.select("id").create({
    workspaceId,
    platform: asVarchar<40>(input.platform),
    externalId: input.externalId,
    name: asVarchar<160>(input.name),
    capabilities: input.capabilities as JsonValue,
    ...tokenFields,
  });
  return created.id;
}

// ---------------------------------------------------------------------------
// Invites (link click validates; the OAuth callback consumes)

export async function findPendingSocialInviteByHash(
  tokenHash: string,
): Promise<{ id: string; workspaceId: string; email: string } | null> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT id AS id, workspace_id AS workspace_id, email AS email
    FROM marketing_social_invites
    WHERE token_hash = ${tokenHash}
      AND status = 'pending'
      AND expires_at > now()
    LIMIT 1`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      email: "pg/text@1",
    })
    .build();
  const [row] = await db.runtime().query(plan);
  return row
    ? { id: row.id, workspaceId: row.workspace_id, email: row.email }
    : null;
}

export async function markSocialInviteUsed(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_invites
    SET status = 'used', used_at = now()
    WHERE id = ${id}::uuid
      AND workspace_id = ${workspaceId}::uuid
      AND status = 'pending'
      AND expires_at > now()
    RETURNING id AS id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}

/**
 * Hands a claimed invite back when the connection it was claimed for failed
 * before any account was saved, so the invitee can retry with the same link.
 */
export async function releaseSocialInvite(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE marketing_social_invites
    SET status = 'pending', used_at = NULL
    WHERE id = ${id}::uuid
      AND workspace_id = ${workspaceId}::uuid
      AND status = 'used'
    RETURNING id AS id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Cross-workspace reads for the tick

export async function listPostsForAccount(
  workspaceId: string,
  accountId: string,
  statuses: ("scheduled" | "published" | "failed" | "draft" | "publishing")[],
): Promise<{ id: string; providerPostId: string | null; scheduledAt: string | null; recurrenceRule: string | null; content: string; mediaUrls: string[]; categoryId: string | null; timezone: string | null; firstComment: string | null; publishedAt: string | null }[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialPost.select(
      "id",
      "providerPostId",
      "scheduledAt",
      "recurrenceRule",
      "content",
      "mediaUrls",
      "categoryId",
      "timezone",
      "firstComment",
      "publishedAt",
      "status",
    )
    .where({ workspaceId, accountId })
    .all();
  return rows
    .filter((row) => statuses.includes(row.status))
    .map((row) => ({
      id: row.id,
      providerPostId: row.providerPostId,
      scheduledAt: iso(row.scheduledAt),
      recurrenceRule: row.recurrenceRule,
      content: row.content,
      mediaUrls: Array.isArray(row.mediaUrls) ? (row.mediaUrls as string[]) : [],
      categoryId: row.categoryId,
      timezone: row.timezone,
      firstComment: row.firstComment,
      publishedAt: iso(row.publishedAt),
    }));
}

/**
 * Published posts with a provider id whose metrics are missing or older than
 * `minIntervalMinutes`, stalest first (random among never-fetched ones, so a
 * post whose network keeps failing can't pin the batch forever).
 */
export async function listRecentPublishedPostRefs(
  limit: number,
  minIntervalMinutes = 60,
): Promise<
  { id: string; workspaceId: string; accountId: string; providerPostId: string }[]
> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT p.id AS id, p.workspace_id AS workspace_id, p.account_id AS account_id,
           p.provider_post_id AS provider_post_id
    FROM marketing_social_posts p
    LEFT JOIN (
      SELECT post_id, max(fetched_at) AS fetched_at
      FROM marketing_social_metrics GROUP BY post_id
    ) m ON m.post_id = p.id
    WHERE p.status = 'published'
      AND p.provider_post_id IS NOT NULL
      AND p.published_at > now() - interval '30 days'
      AND (m.fetched_at IS NULL OR m.fetched_at < now() - make_interval(mins => ${minIntervalMinutes}::int))
    ORDER BY m.fetched_at ASC NULLS FIRST, random()
    LIMIT ${limit}::int`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      account_id: "pg/uuid@1",
      provider_post_id: "pg/text@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    accountId: row.account_id,
    providerPostId: row.provider_post_id,
  }));
}

export type RecurringSeriesHead = {
  id: string;
  workspaceId: string;
  accountId: string;
  content: string;
  mediaUrls: string[];
  recurrenceRule: string;
  timezone: string | null;
  firstComment: string | null;
  categoryId: string | null;
  groupId: string | null;
  approvalState: "none" | "approved";
  scheduledAt: string;
  /** Root post of the series; every later occurrence points at it. */
  seriesId: string;
  /** First occurrence of the series: the anchor all others are computed from. */
  anchorAt: string;
};

/**
 * One row per recurring series whose newest occurrence has published (and
 * whose newest row still carries a rule, so turning recurrence off sticks).
 * Only the newest occurrence is returned, so a series is never expanded twice.
 */
export async function listRecurringSeriesHeads(
  limit: number,
): Promise<RecurringSeriesHead[]> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT p.id AS id, p.workspace_id AS workspace_id, p.account_id AS account_id,
           p.content AS content, p.media_urls AS media_urls,
           p.recurrence_rule AS recurrence_rule, p.timezone AS timezone,
           p.first_comment AS first_comment, p.category_id AS category_id,
           p.group_id AS group_id, p.approval_state AS approval_state,
           p.scheduled_at::text AS scheduled_at,
           COALESCE(p.series_id, p.id) AS series_id,
           COALESCE(root.scheduled_at, p.scheduled_at)::text AS anchor_at
    FROM (
      SELECT DISTINCT ON (COALESCE(x.series_id, x.id)) x.*
      FROM marketing_social_posts x
      WHERE COALESCE(x.series_id, x.id) IN (
        SELECT COALESCE(r.series_id, r.id) FROM marketing_social_posts r
        WHERE r.recurrence_rule IS NOT NULL
      )
      ORDER BY COALESCE(x.series_id, x.id), x.scheduled_at DESC NULLS LAST, x.created_at DESC
    ) p
    LEFT JOIN marketing_social_posts root ON root.id = p.series_id
    WHERE p.recurrence_rule IS NOT NULL
      AND p.status = 'published'
      AND p.scheduled_at IS NOT NULL
      AND p.approval_state IN ('none', 'approved')
    ORDER BY p.scheduled_at ASC
    LIMIT ${limit}::int`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      account_id: "pg/uuid@1",
      content: "pg/text@1",
      media_urls: "pg/jsonb@1",
      recurrence_rule: "pg/text@1",
      timezone: "pg/text@1",
      first_comment: "pg/text@1",
      category_id: "pg/uuid@1",
      group_id: "pg/uuid@1",
      approval_state: "pg/text@1",
      scheduled_at: "pg/text@1",
      series_id: "pg/uuid@1",
      anchor_at: "pg/text@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    accountId: row.account_id,
    content: row.content,
    mediaUrls: Array.isArray(row.media_urls) ? (row.media_urls as string[]) : [],
    recurrenceRule: row.recurrence_rule,
    timezone: row.timezone ?? null,
    firstComment: row.first_comment ?? null,
    categoryId: row.category_id ?? null,
    groupId: row.group_id ?? null,
    approvalState: row.approval_state === "approved" ? "approved" : "none",
    scheduledAt: row.scheduled_at,
    seriesId: row.series_id,
    anchorAt: row.anchor_at,
  }));
}

/**
 * Inserts the next occurrence of a series. The unique (series_id, scheduled_at)
 * index makes this idempotent: if another tick got there first, nothing is
 * inserted and false is returned.
 */
export async function insertRecurringOccurrence(
  head: RecurringSeriesHead,
  scheduledAt: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    INSERT INTO marketing_social_posts
      (id, workspace_id, account_id, content, media_urls, status, scheduled_at,
       group_id, category_id, first_comment, timezone, recurrence_rule,
       approval_state, series_id, updated_at)
    VALUES (gen_random_uuid(), ${head.workspaceId}::uuid, ${head.accountId}::uuid,
       ${head.content}::text, ${JSON.stringify(head.mediaUrls)}::jsonb, 'scheduled',
       ${scheduledAt}::timestamptz, NULLIF(${head.groupId ?? ""}::text, '')::uuid, NULLIF(${head.categoryId ?? ""}::text, '')::uuid,
       NULLIF(${head.firstComment ?? ""}::text, ''), NULLIF(${head.timezone ?? ""}::text, ''), ${head.recurrenceRule}::text,
       ${head.approvalState}::text, ${head.seriesId}::uuid, now())
    ON CONFLICT (series_id, scheduled_at) WHERE series_id IS NOT NULL DO NOTHING
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/** Ends a series (its rule ran out): the newest occurrence stops recurring. */
export async function endRecurringSeries(
  workspaceId: string,
  postId: string,
): Promise<void> {
  await getDb()
    .orm.public.MarketingSocialPost.select("id")
    .where({ id: postId, workspaceId })
    .update({ recurrenceRule: null });
}

/**
 * Drafts waiting in a category queue that can actually be placed: an explicit
 * `queued` draft whose category has a slot usable by its account, on a
 * connected account. Least-recently-attempted first, and at most
 * `perWorkspace` per workspace so one busy workspace can't starve the others.
 */
export async function listQueuedCategoryPosts(
  limit: number,
  perWorkspace = 10,
): Promise<
  { id: string; workspaceId: string; accountId: string; categoryId: string }[]
> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT id AS id, workspace_id AS workspace_id, account_id AS account_id,
           category_id AS category_id
    FROM (
      SELECT p.id, p.workspace_id, p.account_id, p.category_id,
             p.queue_attempted_at, p.created_at,
             row_number() OVER (
               PARTITION BY p.workspace_id
               ORDER BY p.queue_attempted_at ASC NULLS FIRST, p.created_at ASC
             ) AS rn
      FROM marketing_social_posts p
      JOIN marketing_social_accounts a
        ON a.id = p.account_id AND a.workspace_id = p.workspace_id AND a.status = 'connected'
      WHERE p.status = 'draft'
        AND p.queued
        AND p.category_id IS NOT NULL
        AND p.scheduled_at IS NULL
        AND p.approval_state IN ('none', 'approved')
        AND EXISTS (
          SELECT 1 FROM marketing_social_queue_slots sl
          WHERE sl.category_id = p.category_id
            AND sl.workspace_id = p.workspace_id
            AND (sl.account_id IS NULL OR sl.account_id = p.account_id)
        )
    ) ranked
    WHERE rn <= ${perWorkspace}::int
    ORDER BY rn ASC, queue_attempted_at ASC NULLS FIRST, created_at ASC
    LIMIT ${limit}::int`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      account_id: "pg/uuid@1",
      category_id: "pg/uuid@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    accountId: row.account_id,
    categoryId: row.category_id,
  }));
}

/** Stamps queued posts as looked at, so a post that can't be placed rotates to the back. */
export async function markSocialQueueAttempted(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const plan = getDb().raw.sql`
    UPDATE marketing_social_posts SET queue_attempted_at = now()
    WHERE id = ANY(string_to_array(${ids.join(",")}::text, ',')::uuid[])
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  await getDb().runtime().query(plan);
}

/**
 * Gives a queued draft its slot. Fenced on the draft still being an
 * unscheduled queued draft, so an edit made in the meantime wins.
 */
export async function scheduleQueuedSocialPost(
  workspaceId: string,
  id: string,
  scheduledAt: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE marketing_social_posts
    SET status = 'scheduled', scheduled_at = ${scheduledAt}::timestamptz,
        queued = false, attempts = 0, next_attempt_at = NULL, updated_at = now()
    WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid
      AND status = 'draft' AND queued AND scheduled_at IS NULL
      AND approval_state IN ('none', 'approved')
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/** Scheduled post times for an account, used to find the next free queue slot. */
export async function listScheduledTimes(
  workspaceId: string,
  accountId: string,
): Promise<string[]> {
  const rows = await listPostsForAccount(workspaceId, accountId, ["scheduled"]);
  return rows.map((row) => row.scheduledAt).filter((v): v is string => !!v);
}
