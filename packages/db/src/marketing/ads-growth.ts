import { cpaFrom, roasFrom } from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import {
  MarketingAdAccountNotFoundError,
  MarketingAdCampaignNotFoundError,
  MarketingAdPixelNotFoundError,
} from "./errors";
import { parseMinorSum, spendToMinorFor } from "./money";

// ---------------------------------------------------------------------------
// Ad manager: pixels, consent-gated server-side conversions and ROI.

type Stamp = { toString(): string };

export type AdPixelRecord = {
  id: string;
  workspaceId: string;
  accountId: string;
  platform: string;
  pixelId: string;
  name: string;
  status: "connected" | "disconnected" | "error";
  createdAt: string;
  updatedAt: string;
};

export type AdConversionRecord = {
  id: string;
  platform: string;
  pixelId: string | null;
  campaignId: string | null;
  eventName: string;
  valueMinor: number;
  currency: string;
  consent: boolean;
  status: "simulated" | "sent" | "blocked_no_consent" | "failed";
  occurredAt: string;
  createdAt: string;
};

export type AdRoiRecord = {
  campaignId: string;
  name: string;
  platform: string;
  currency: string;
  spendMinor: number;
  revenueMinor: number;
  conversions: number;
  roas: number | null;
  cpaMinor: number | null;
};

const pixelFields = [
  "id",
  "workspaceId",
  "accountId",
  "platform",
  "pixelId",
  "name",
  "status",
  "createdAt",
  "updatedAt",
] as const;

function toPixel(row: {
  id: string;
  workspaceId: string;
  accountId: string;
  platform: string;
  pixelId: string;
  name: string;
  status: "connected" | "disconnected" | "error";
  createdAt: Stamp;
  updatedAt: Stamp;
}): AdPixelRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    accountId: row.accountId,
    platform: row.platform,
    pixelId: row.pixelId,
    name: row.name,
    status: row.status,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function listAdPixels(
  workspaceId: string,
): Promise<AdPixelRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingAdPixel.select(...pixelFields)
    .where({ workspaceId })
    .orderBy((p) => p.createdAt.desc())
    .all();
  return rows.map(toPixel);
}

export async function createAdPixel(
  workspaceId: string,
  input: { accountId: string; pixelId: string; name: string },
): Promise<AdPixelRecord> {
  const db = getDb();
  const account = await db.orm.public.MarketingAdAccount.select(
    "id",
    "platform",
  )
    .where({ id: input.accountId, workspaceId })
    .first();
  if (!account) throw new MarketingAdAccountNotFoundError();
  const row = await db.orm.public.MarketingAdPixel.select(...pixelFields).create({
    workspaceId,
    accountId: account.id,
    platform: asVarchar<40>(account.platform),
    pixelId: asVarchar<120>(input.pixelId),
    name: asVarchar<160>(input.name),
  });
  return toPixel(row);
}

export async function deleteAdPixel(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingAdPixel.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingAdPixel.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A conversion's `pixel_id` stores the provider's pixel string (what the ad
 * platform knows), not our row id. Resolves a caller's reference to that
 * string, but only for a pixel registered in this workspace for the same
 * platform. Our row id is accepted too and mapped to its provider string, so
 * stored values stay uniform.
 */
export async function resolveAdPixelId(
  workspaceId: string,
  platform: string,
  ref: string,
): Promise<string> {
  const pixels = getDb().orm.public.MarketingAdPixel;
  const byProvider = await pixels
    .select("pixelId")
    .where({ workspaceId, platform: asVarchar<40>(platform), pixelId: asVarchar<120>(ref) })
    .first();
  if (byProvider) return byProvider.pixelId;
  if (UUID.test(ref)) {
    const byRow = await pixels
      .select("pixelId")
      .where({ id: ref, workspaceId, platform: asVarchar<40>(platform) })
      .first();
    if (byRow) return byRow.pixelId;
  }
  throw new MarketingAdPixelNotFoundError();
}

const conversionFields = [
  "id",
  "platform",
  "pixelId",
  "campaignId",
  "eventName",
  "valueMinor",
  "currency",
  "consent",
  "status",
  "occurredAt",
  "createdAt",
] as const;

function toConversion(row: {
  id: string;
  platform: string;
  pixelId: string | null;
  campaignId: string | null;
  eventName: string;
  valueMinor: number;
  currency: string;
  consent: boolean;
  status: AdConversionRecord["status"];
  occurredAt: Stamp;
  createdAt: Stamp;
}): AdConversionRecord {
  return {
    id: row.id,
    platform: row.platform,
    pixelId: row.pixelId,
    campaignId: row.campaignId,
    eventName: row.eventName,
    valueMinor: row.valueMinor,
    currency: row.currency,
    consent: row.consent,
    status: row.status,
    occurredAt: row.occurredAt.toString(),
    createdAt: row.createdAt.toString(),
  };
}

export async function listAdConversions(
  workspaceId: string,
  limit: number,
): Promise<AdConversionRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingAdConversion.select(...conversionFields)
    .where({ workspaceId })
    .orderBy((c) => c.occurredAt.desc())
    .limit(limit)
    .all();
  return rows.map(toConversion);
}

/**
 * Stores a conversion. Without consent the event is kept only as a blocked
 * marker: no identifier is stored and nothing may be sent to the platform.
 * `emailHash` must already be a SHA-256 hex digest.
 */
export async function recordAdConversion(
  workspaceId: string,
  input: {
    platform: string;
    pixelId: string | null;
    campaignId: string | null;
    eventName: string;
    valueMinor: number;
    currency: string;
    emailHash: string | null;
    consent: boolean;
    status: AdConversionRecord["status"];
  },
): Promise<AdConversionRecord> {
  if (input.campaignId) {
    const campaign = await getDb()
      .orm.public.MarketingAdCampaign.select("id")
      .where({ id: input.campaignId, workspaceId })
      .first();
    if (!campaign) throw new MarketingAdCampaignNotFoundError();
  }
  const pixelId = input.pixelId
    ? await resolveAdPixelId(workspaceId, input.platform, input.pixelId)
    : null;
  const row = await getDb()
    .orm.public.MarketingAdConversion.select(...conversionFields)
    .create({
      workspaceId,
      platform: asVarchar<40>(input.platform),
      pixelId,
      campaignId: input.campaignId,
      eventName: asVarchar<80>(input.eventName),
      valueMinor: input.valueMinor,
      currency: asVarchar<8>(input.currency),
      emailHash: input.consent ? input.emailHash : null,
      consent: input.consent,
      status: input.status,
      occurredAt: Temporal.Now.instant(),
    });
  return toConversion(row);
}

/**
 * Per-campaign return on ad spend: provider-mirrored spend against the value
 * of consented conversions attributed to the campaign.
 */
export async function getAdRoi(workspaceId: string): Promise<AdRoiRecord[]> {
  const db = getDb();
  const [campaigns, accounts] = await Promise.all([
    db.orm.public.MarketingAdCampaign.select(
      "id",
      "accountId",
      "name",
      "currency",
      "stats",
    )
      .where({ workspaceId })
      .all(),
    db.orm.public.MarketingAdAccount.select("id", "platform")
      .where({ workspaceId })
      .all(),
  ]);
  const plan = db.raw.sql`
    SELECT campaign_id AS campaign_id,
           currency AS currency,
           count(*)::int AS conversions,
           coalesce(sum(value_minor), 0)::text AS revenue
    FROM marketing_ad_conversions
    WHERE workspace_id = ${workspaceId}::uuid
      AND campaign_id IS NOT NULL
      AND consent = true
      AND status <> 'failed'
    GROUP BY campaign_id, currency`
    .returnsRow({
      campaign_id: "pg/uuid@1",
      currency: "pg/text@1",
      conversions: "pg/int4@1",
      revenue: "pg/text@1",
    })
    .build();
  // Revenue is only comparable with spend in the campaign's own currency, so
  // conversions recorded in another currency are left out of its ROI.
  const sums = new Map(
    (await db.runtime().query(plan)).map((row) => [
      `${row.campaign_id}:${row.currency.toUpperCase()}`,
      row,
    ]),
  );
  const platforms = new Map(accounts.map((a) => [a.id, a.platform]));
  return campaigns.map((campaign) => {
    const stats =
      typeof campaign.stats === "object" && campaign.stats !== null
        ? (campaign.stats as { spend?: unknown })
        : {};
    const spendMinor = spendToMinorFor(
      typeof stats.spend === "number" ? stats.spend : 0,
      campaign.currency,
    );
    const own = sums.get(`${campaign.id}:${campaign.currency.toUpperCase()}`);
    const revenueMinor = parseMinorSum(own?.revenue);
    const conversions = own?.conversions ?? 0;
    return {
      campaignId: campaign.id,
      name: campaign.name,
      platform: platforms.get(campaign.accountId) ?? "",
      currency: campaign.currency,
      spendMinor,
      revenueMinor,
      conversions,
      roas: roasFrom(spendMinor, revenueMinor),
      cpaMinor: cpaFrom(spendMinor, conversions),
    };
  });
}
