import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { MarketingAdAccountNotFoundError } from "./errors";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type AdConnectionStatus = "connected" | "disconnected" | "error";
export type AdCampaignStatus = "draft" | "active" | "paused" | "removed";

export type AdCampaignStatsRecord = {
  impressions: number;
  clicks: number;
  spend: number;
};

export type MarketingAdAccountRecord = {
  id: string;
  workspaceId: string;
  platform: string;
  externalId: string;
  name: string;
  status: AdConnectionStatus;
  createdAt: string;
  updatedAt: string;
};

export type MarketingAdCampaignRecord = {
  id: string;
  workspaceId: string;
  accountId: string;
  name: string;
  objective: string;
  status: AdCampaignStatus;
  budget: number | null;
  currency: string;
  providerCampaignId: string | null;
  stats: AdCampaignStatsRecord | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingAdAccountCreate = {
  platform: string;
  externalId: string;
  name: string;
};

export type MarketingAdCampaignCreate = {
  accountId: string;
  name: string;
  objective: string;
  status: "draft" | "active" | "paused";
  budget: number | null;
  currency: string;
};

export type MarketingAdCampaignUpdate = {
  accountId?: string;
  name?: string;
  objective?: string;
  status?: AdCampaignStatus;
  budget?: number | null;
  currency?: string;
};

export type MarketingAdCampaignStatsPatch = {
  stats?: AdCampaignStatsRecord | null;
  lastError?: string | null;
  providerCampaignId?: string | null;
};

const accountFields = [
  "id",
  "workspaceId",
  "platform",
  "externalId",
  "name",
  "status",
  "createdAt",
  "updatedAt",
] as const;

const campaignFields = [
  "id",
  "workspaceId",
  "accountId",
  "name",
  "objective",
  "status",
  "budget",
  "currency",
  "providerCampaignId",
  "stats",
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
  status: AdConnectionStatus;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

type CampaignRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  name: string;
  objective: string;
  status: AdCampaignStatus;
  budget: number | null;
  currency: string;
  providerCampaignId: string | null;
  stats: unknown;
  lastError: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toAccountRecord(row: AccountRow): MarketingAdAccountRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    platform: row.platform,
    externalId: row.externalId,
    name: row.name,
    status: row.status,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toCampaignRecord(row: CampaignRow): MarketingAdCampaignRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    accountId: row.accountId,
    name: row.name,
    objective: row.objective,
    status: row.status,
    budget: row.budget,
    currency: row.currency,
    providerCampaignId: row.providerCampaignId,
    stats: row.stats as AdCampaignStatsRecord | null,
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
    .orm.public.MarketingAdAccount.select("id")
    .where({ id: accountId, workspaceId })
    .first();
  if (!row) throw new MarketingAdAccountNotFoundError();
}

// ---------------------------------------------------------------------------
// Accounts

export async function listAdAccounts(
  workspaceId: string,
): Promise<MarketingAdAccountRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingAdAccount.select(...accountFields)
    .where({ workspaceId })
    .orderBy((a) => a.name.asc())
    .all();
  return rows.map((row) => toAccountRecord(row as AccountRow));
}

export async function getAdAccount(
  workspaceId: string,
  id: string,
): Promise<MarketingAdAccountRecord | null> {
  const row = await getDb()
    .orm.public.MarketingAdAccount.select(...accountFields)
    .where({ id, workspaceId })
    .first();
  return row ? toAccountRecord(row as AccountRow) : null;
}

export async function createAdAccount(
  workspaceId: string,
  input: MarketingAdAccountCreate,
): Promise<MarketingAdAccountRecord> {
  const row = await getDb()
    .orm.public.MarketingAdAccount.select(...accountFields)
    .create({
      workspaceId,
      platform: asVarchar<40>(input.platform),
      externalId: input.externalId,
      name: asVarchar<160>(input.name),
    });
  return toAccountRecord(row as AccountRow);
}

export async function updateAdAccountStatus(
  workspaceId: string,
  id: string,
  status: AdConnectionStatus,
): Promise<MarketingAdAccountRecord | null> {
  const row = await getDb()
    .orm.public.MarketingAdAccount.select(...accountFields)
    .where({ id, workspaceId })
    .update({ status });
  return row ? toAccountRecord(row as AccountRow) : null;
}

export async function deleteAdAccount(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingAdAccount.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingAdAccount.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Campaigns

export async function listAdCampaigns(
  workspaceId: string,
  input: { page: number; pageSize: number; search?: string },
): Promise<PageResult<MarketingAdCampaignRecord>> {
  const rows = await getDb()
    .orm.public.MarketingAdCampaign.select(...campaignFields)
    .where({ workspaceId })
    .orderBy((c) => c.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toCampaignRecord(row as CampaignRow))
    .filter((row) => matchesSearch(input.search, row.name, row.objective));
  return pageOf(items, input.page, input.pageSize);
}

export async function getAdCampaignById(
  workspaceId: string,
  id: string,
): Promise<MarketingAdCampaignRecord | null> {
  const row = await getDb()
    .orm.public.MarketingAdCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .first();
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export async function createAdCampaign(
  workspaceId: string,
  input: MarketingAdCampaignCreate,
): Promise<MarketingAdCampaignRecord> {
  await verifyAccount(workspaceId, input.accountId);
  const row = await getDb()
    .orm.public.MarketingAdCampaign.select(...campaignFields)
    .create({
      workspaceId,
      accountId: input.accountId,
      name: asVarchar<160>(input.name),
      objective: asVarchar<60>(input.objective),
      status: input.status,
      budget: input.budget,
      currency: asVarchar<8>(input.currency),
    });
  return toCampaignRecord(row as CampaignRow);
}

export async function updateAdCampaign(
  workspaceId: string,
  id: string,
  patch: MarketingAdCampaignUpdate,
): Promise<MarketingAdCampaignRecord | null> {
  if (patch.accountId) await verifyAccount(workspaceId, patch.accountId);
  const row = await getDb()
    .orm.public.MarketingAdCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.accountId !== undefined ? { accountId: patch.accountId } : {}),
      ...(patch.name !== undefined ? { name: asVarchar<160>(patch.name) } : {}),
      ...(patch.objective !== undefined
        ? { objective: asVarchar<60>(patch.objective) }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.budget !== undefined ? { budget: patch.budget } : {}),
      ...(patch.currency !== undefined
        ? { currency: asVarchar<8>(patch.currency) }
        : {}),
    });
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export async function patchAdCampaignStats(
  workspaceId: string,
  id: string,
  patch: MarketingAdCampaignStatsPatch,
): Promise<MarketingAdCampaignRecord | null> {
  const row = await getDb()
    .orm.public.MarketingAdCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.stats !== undefined
        ? { stats: (patch.stats === null ? null : patch.stats) as JsonValue }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
      ...(patch.providerCampaignId !== undefined
        ? { providerCampaignId: patch.providerCampaignId }
        : {}),
    });
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export async function deleteAdCampaign(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingAdCampaign.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingAdCampaign.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}
