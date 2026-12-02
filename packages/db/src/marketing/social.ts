import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { MarketingSocialAccountNotFoundError } from "./errors";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type SocialConnectionStatus = "connected" | "disconnected" | "error";

export type SocialCapabilitiesRecord = {
  supportsSchedule: boolean;
  supportsMedia: boolean;
  supportsInsights: boolean;
};

export type SocialPostStatus = "draft" | "scheduled" | "published" | "failed";

export type MarketingSocialAccountRecord = {
  id: string;
  workspaceId: string;
  platform: string;
  externalId: string;
  name: string;
  status: SocialConnectionStatus;
  capabilities: SocialCapabilitiesRecord;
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
};

export type MarketingSocialPostUpdate = {
  accountId?: string;
  content?: string;
  mediaUrls?: string[];
  status?: "draft" | "scheduled";
  scheduledAt?: string | null;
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
  input: { page: number; pageSize: number; search?: string },
): Promise<PageResult<MarketingSocialPostRecord>> {
  const rows = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .where({ workspaceId })
    .orderBy((p) => p.createdAt.desc())
    .all();
  const items = rows
    .map((row) => toPostRecord(row as PostRow))
    .filter((row) => matchesSearch(input.search, row.content));
  return pageOf(items, input.page, input.pageSize);
}

export async function createSocialPost(
  workspaceId: string,
  input: MarketingSocialPostCreate,
): Promise<MarketingSocialPostRecord> {
  await verifyAccount(workspaceId, input.accountId);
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
    });
  return toPostRecord(row as PostRow);
}

export async function updateSocialPost(
  workspaceId: string,
  id: string,
  patch: MarketingSocialPostUpdate,
): Promise<MarketingSocialPostRecord | null> {
  if (patch.accountId) await verifyAccount(workspaceId, patch.accountId);
  const row = await getDb()
    .orm.public.MarketingSocialPost.select(...postFields)
    .where({ id, workspaceId })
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
    });
  return row ? toPostRecord(row as PostRow) : null;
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
