import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import {
  MarketingSocialAccountNotFoundError,
  MarketingSocialCategoryNotFoundError,
  MarketingSocialPostNotEditableError,
} from "./errors";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type SocialConnectionStatus = "connected" | "disconnected" | "error";

export type SocialCapabilitiesRecord = {
  supportsSchedule: boolean;
  supportsMedia: boolean;
  supportsInsights: boolean;
};

export type SocialPostStatus =
  "draft" | "scheduled" | "publishing" | "published" | "failed";

export type MarketingSocialAccountRecord = {
  id: string;
  workspaceId: string;
  platform: string;
  externalId: string;
  name: string;
  status: SocialConnectionStatus;
  capabilities: SocialCapabilitiesRecord;
  lastError: string | null;
  tokenExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingSocialPostRecord = {
  id: string;
  workspaceId: string;
  accountId: string;
  content: string;
  mediaUrls: string[];
  status: SocialPostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  providerPostId: string | null;
  lastError: string | null;
  groupId: string | null;
  categoryId: string | null;
  firstComment: string | null;
  timezone: string | null;
  recurrenceRule: string | null;
  approvalState: "none" | "pending" | "approved" | "rejected";
  attempts: number;
  nextAttemptAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingSocialAccountCreate = {
  platform: string;
  externalId: string;
  name: string;
  capabilities: SocialCapabilitiesRecord;
};

export type MarketingSocialPostCreate = {
  accountId: string;
  content: string;
  mediaUrls: string[];
  status: "draft" | "scheduled";
  scheduledAt?: string | null;
  groupId?: string | null;
  categoryId?: string | null;
  firstComment?: string | null;
  timezone?: string | null;
  recurrenceRule?: string | null;
  approvalState?: "none" | "pending" | "approved" | "rejected";
  /** True for a draft that waits in its category queue for the next free slot. */
  queued?: boolean;
};

export type MarketingSocialPostListFilter = {
  status?: SocialPostStatus;
  accountId?: string;
  /** Inclusive bounds on `scheduledAt` (ISO instants). */
  from?: string;
  to?: string;
};

export type MarketingSocialPostUpdate = {
  accountId?: string;
  content?: string;
  mediaUrls?: string[];
  status?: "draft" | "scheduled";
  scheduledAt?: string | null;
  categoryId?: string | null;
  firstComment?: string | null;
  timezone?: string | null;
  recurrenceRule?: string | null;
  approvalState?: "none" | "pending" | "approved" | "rejected";
  queued?: boolean;
};

export type MarketingSocialPostStatePatch = {
  status?: SocialPostStatus;
  publishedAt?: string | null;
  providerPostId?: string | null;
  lastError?: string | null;
};

const accountFields = [
  "id",
  "workspaceId",
  "platform",
  "externalId",
  "name",
  "status",
  "capabilities",
  "lastError",
  "tokenExpiresAt",
  "createdAt",
  "updatedAt",
] as const;

const postFields = [
  "id",
  "workspaceId",
  "accountId",
  "content",
  "mediaUrls",
  "status",
  "scheduledAt",
  "publishedAt",
  "providerPostId",
  "lastError",
  "groupId",
  "categoryId",
  "firstComment",
  "timezone",
  "recurrenceRule",
  "approvalState",
  "attempts",
  "nextAttemptAt",
  "createdAt",
  "updatedAt",
] as const;

type AccountRow = {
  id: string;
  workspaceId: string;
  platform: string;
  externalId: string;
  name: string;
  status: SocialConnectionStatus;
  capabilities: unknown;
  lastError: string | null;
  tokenExpiresAt: { toString(): string } | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

type PostRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  content: string;
  mediaUrls: unknown;
  status: SocialPostStatus;
  scheduledAt: { toString(): string } | null;
  publishedAt: { toString(): string } | null;
  providerPostId: string | null;
  lastError: string | null;
  groupId: string | null;
  categoryId: string | null;
  firstComment: string | null;
  timezone: string | null;
  recurrenceRule: string | null;
  approvalState: "none" | "pending" | "approved" | "rejected";
  attempts: number;
  nextAttemptAt: { toString(): string } | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toCapabilities(value: unknown): SocialCapabilitiesRecord {
  const raw =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  // Older rows stored short keys (`schedule`, `post`); both shapes read here so
  // the contract's shape is the only thing that leaves this boundary.
  return {
    supportsSchedule:
      raw["supportsSchedule"] === true || raw["schedule"] === true,
    supportsMedia: raw["supportsMedia"] === true || raw["media"] === true,
    supportsInsights:
      raw["supportsInsights"] === true || raw["insights"] === true,
  };
}

function toAccountRecord(row: AccountRow): MarketingSocialAccountRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    platform: row.platform,
    externalId: row.externalId,
    name: row.name,
    status: row.status,
    capabilities: toCapabilities(row.capabilities),
    lastError: row.lastError,
    tokenExpiresAt: row.tokenExpiresAt ? row.tokenExpiresAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toPostRecord(row: PostRow): MarketingSocialPostRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    accountId: row.accountId,
    content: row.content,
    mediaUrls: row.mediaUrls as string[],
    status: row.status,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toString() : null,
    publishedAt: row.publishedAt ? row.publishedAt.toString() : null,
    providerPostId: row.providerPostId,
    lastError: row.lastError,
    groupId: row.groupId,
    categoryId: row.categoryId,
    firstComment: row.firstComment,
    timezone: row.timezone,
    recurrenceRule: row.recurrenceRule,
    approvalState: row.approvalState,
    attempts: row.attempts,
    nextAttemptAt: row.nextAttemptAt ? row.nextAttemptAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

async function verifyAccount(
  workspaceId: string,
  accountId: string,
): Promise<void> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select("id")
    .where({ id: accountId, workspaceId })
    .first();
  if (!row) throw new MarketingSocialAccountNotFoundError();
}

async function verifyCategory(
  workspaceId: string,
  categoryId: string,
): Promise<void> {
  const row = await getDb()
    .orm.public.MarketingSocialCategory.select("id")
    .where({ id: categoryId, workspaceId })
    .first();
  if (!row) throw new MarketingSocialCategoryNotFoundError();
}

// ---------------------------------------------------------------------------
// Accounts

export async function listSocialAccounts(
  workspaceId: string,
): Promise<MarketingSocialAccountRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSocialAccount.select(...accountFields)
    .where({ workspaceId })
    .orderBy((a) => a.name.asc())
    .all();
  return rows.map((row) => toAccountRecord(row as AccountRow));
}

export async function getSocialAccount(
  workspaceId: string,
  id: string,
): Promise<MarketingSocialAccountRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select(...accountFields)
    .where({ id, workspaceId })
    .first();
  return row ? toAccountRecord(row as AccountRow) : null;
}

export async function createSocialAccount(
  workspaceId: string,
  input: MarketingSocialAccountCreate,
): Promise<MarketingSocialAccountRecord> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select(...accountFields)
    .create({
      workspaceId,
      platform: asVarchar<40>(input.platform),
      externalId: input.externalId,
      name: asVarchar<160>(input.name),
      capabilities: input.capabilities as JsonValue,
    });
  return toAccountRecord(row as AccountRow);
}

export async function updateSocialAccountStatus(
  workspaceId: string,
  id: string,
  status: SocialConnectionStatus,
): Promise<MarketingSocialAccountRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select(...accountFields)
    .where({ id, workspaceId })
    .update({ status });
  return row ? toAccountRecord(row as AccountRow) : null;
}

export async function deleteSocialAccount(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialAccount.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingSocialAccount.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Posts

export async function listSocialPosts(
  workspaceId: string,
  input: {
    page: number;
    pageSize: number;
    search?: string;
  } & MarketingSocialPostListFilter,
): Promise<PageResult<MarketingSocialPostRecord>> {
  // Free-text search has no index, so it keeps the in-memory path. Every
  // other listing pages in SQL instead of reading the whole table.
  if (input.search?.trim()) return searchSocialPosts(workspaceId, input);
  const db = getDb();
  const from = input.from ? Temporal.Instant.from(input.from) : null;
  const to = input.to ? Temporal.Instant.from(input.to) : null;
  const rows = await db.orm.public.MarketingSocialPost.select(...postFields)
    .where((p) =>
      and(
        p.workspaceId.eq(workspaceId),
        ...(input.status ? [p.status.eq(input.status)] : []),
        ...(input.accountId ? [p.accountId.eq(input.accountId)] : []),
        ...(from ? [p.scheduledAt.gte(from)] : []),
        ...(to ? [p.scheduledAt.lte(to)] : []),
      ),
    )
    .orderBy([(p) => p.createdAt.desc(), (p) => p.id.desc()])
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize)
    .all();
  const status = input.status ?? "";
  const accountId = input.accountId ?? "";
  const fromText = from?.toString() ?? "";
  const toText = to?.toString() ?? "";
  const plan = db.raw.sql`
    SELECT count(*)::int AS total FROM marketing_social_posts
    WHERE workspace_id = ${workspaceId}::uuid
      AND (${status} = '' OR status = ${status})
      AND (${accountId} = '' OR account_id::text = ${accountId})
      AND (${fromText} = '' OR scheduled_at >= NULLIF(${fromText}, '')::timestamptz)
      AND (${toText} = '' OR scheduled_at <= NULLIF(${toText}, '')::timestamptz)`
    .returnsRow({ total: "pg/int4@1" })
    .build();
  const [count] = await db.runtime().query(plan);
  return {
    items: rows.map((row) => toPostRecord(row as PostRow)),
    total: count?.total ?? 0,
    page: input.page,
    pageSize: input.pageSize,
  };
}

async function searchSocialPosts(
  workspaceId: string,
  input: {
    page: number;
    pageSize: number;
    search?: string;
  } & MarketingSocialPostListFilter,
): Promise<PageResult<MarketingSocialPostRecord>> {
  const rows = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .where({
      workspaceId,
      ...(input.status ? { status: input.status } : {}),
      ...(input.accountId ? { accountId: input.accountId } : {}),
    })
    .orderBy((p) => p.createdAt.desc())
    .all();
  const from = input.from ? Temporal.Instant.from(input.from) : null;
  const to = input.to ? Temporal.Instant.from(input.to) : null;
  const items = rows
    .map((row) => toPostRecord(row as PostRow))
    .filter((row) => matchesSearch(input.search, row.content))
    .filter((row) => {
      if (!from && !to) return true;
      if (!row.scheduledAt) return false;
      const at = Temporal.Instant.from(row.scheduledAt);
      if (from && Temporal.Instant.compare(at, from) < 0) return false;
      if (to && Temporal.Instant.compare(at, to) > 0) return false;
      return true;
    });
  return pageOf(items, input.page, input.pageSize);
}

export async function getSocialPostById(
  workspaceId: string,
  id: string,
): Promise<MarketingSocialPostRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .where({ id, workspaceId })
    .first();
  return row ? toPostRecord(row as PostRow) : null;
}

export async function createSocialPost(
  workspaceId: string,
  input: MarketingSocialPostCreate,
): Promise<MarketingSocialPostRecord> {
  await verifyAccount(workspaceId, input.accountId);
  if (input.categoryId) await verifyCategory(workspaceId, input.categoryId);
  const row = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .create({
      workspaceId,
      accountId: input.accountId,
      content: input.content,
      mediaUrls: input.mediaUrls as JsonValue,
      status: input.status,
      scheduledAt: input.scheduledAt
        ? Temporal.Instant.from(input.scheduledAt)
        : null,
      groupId: input.groupId ?? null,
      categoryId: input.categoryId ?? null,
      firstComment: input.firstComment ?? null,
      timezone: input.timezone ?? null,
      recurrenceRule: input.recurrenceRule ?? null,
      approvalState: input.approvalState ?? "none",
      queued: input.queued ?? false,
    });
  return toPostRecord(row as PostRow);
}

const EDITABLE_STATUSES: readonly SocialPostStatus[] = [
  "draft",
  "scheduled",
  "failed",
];

/**
 * Edits a post that hasn't gone out. A post being published, or already
 * published, can't change underneath the worker. Moving a post to `scheduled`
 * (or changing its time) clears the retry state so it doesn't inherit a spent
 * attempt budget, and changing an approved post's content sends it back to
 * review. Returns null when the post doesn't exist.
 */
export async function updateSocialPost(
  workspaceId: string,
  id: string,
  patch: MarketingSocialPostUpdate,
): Promise<MarketingSocialPostRecord | null> {
  const existing = await getSocialPostById(workspaceId, id);
  if (!existing) return null;
  if (!EDITABLE_STATUSES.includes(existing.status)) {
    throw new MarketingSocialPostNotEditableError();
  }
  if (patch.accountId !== undefined && patch.accountId !== existing.accountId) {
    if (existing.providerPostId) {
      throw new MarketingSocialPostNotEditableError(
        "A post that has been published can't move to another account.",
      );
    }
    await verifyAccount(workspaceId, patch.accountId);
  }
  if (patch.categoryId) await verifyCategory(workspaceId, patch.categoryId);

  const nextStatus = patch.status ?? existing.status;
  const nextScheduledAt =
    patch.scheduledAt !== undefined ? patch.scheduledAt : existing.scheduledAt;
  const nextRule =
    patch.recurrenceRule !== undefined
      ? patch.recurrenceRule
      : existing.recurrenceRule;
  if (nextStatus === "scheduled" && !nextScheduledAt && !nextRule) {
    throw new MarketingSocialPostNotEditableError(
      "Pick a time to schedule this post.",
    );
  }
  const scheduleChanged =
    nextStatus === "scheduled" &&
    (existing.status !== "scheduled" ||
      (patch.scheduledAt !== undefined &&
        patch.scheduledAt !== null &&
        existing.scheduledAt !== null &&
        !Temporal.Instant.from(patch.scheduledAt).equals(
          Temporal.Instant.from(existing.scheduledAt),
        )) ||
      (patch.scheduledAt !== undefined &&
        (patch.scheduledAt === null) !== (existing.scheduledAt === null)));
  const contentChanged =
    (patch.content !== undefined && patch.content !== existing.content) ||
    (patch.mediaUrls !== undefined &&
      JSON.stringify(patch.mediaUrls) !== JSON.stringify(existing.mediaUrls));
  const approvalState =
    patch.approvalState !== undefined
      ? patch.approvalState
      : existing.approvalState === "approved" && contentChanged
        ? "pending"
        : undefined;

  const row = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    // Fenced on the status we validated against, so a worker claiming the post
    // between the read and the write turns this into a no-op instead of a clobber.
    .where({ id, workspaceId, status: existing.status })
    .update({
      ...(patch.accountId !== undefined ? { accountId: patch.accountId } : {}),
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.mediaUrls !== undefined
        ? { mediaUrls: patch.mediaUrls as JsonValue }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.scheduledAt !== undefined
        ? {
            scheduledAt: patch.scheduledAt
              ? Temporal.Instant.from(patch.scheduledAt)
              : null,
          }
        : {}),
      ...(patch.categoryId !== undefined
        ? { categoryId: patch.categoryId }
        : {}),
      ...(patch.firstComment !== undefined
        ? { firstComment: patch.firstComment }
        : {}),
      ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
      ...(patch.recurrenceRule !== undefined
        ? { recurrenceRule: patch.recurrenceRule }
        : {}),
      ...(approvalState !== undefined ? { approvalState } : {}),
      ...(patch.queued !== undefined ? { queued: patch.queued } : {}),
      ...(scheduleChanged
        ? { attempts: 0, nextAttemptAt: null, claimedAt: null, lastError: null }
        : {}),
    });
  if (!row)
    throw new MarketingSocialPostNotEditableError(
      "This post changed while you were editing it. Refresh and try again.",
    );
  return toPostRecord(row as PostRow);
}

export async function patchSocialPostState(
  workspaceId: string,
  id: string,
  patch: MarketingSocialPostStatePatch,
): Promise<MarketingSocialPostRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.publishedAt !== undefined
        ? {
            publishedAt: patch.publishedAt
              ? Temporal.Instant.from(patch.publishedAt)
              : null,
          }
        : {}),
      ...(patch.providerPostId !== undefined
        ? { providerPostId: patch.providerPostId }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
    });
  return row ? toPostRecord(row as PostRow) : null;
}

export async function deleteSocialPost(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSocialPost.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingSocialPost.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}
