import type {
  AffiliateLedgerKind,
  CommissionType,
} from "@systemcraft/shared";
import {
  commissionFor,
  signedLedgerAmount,
  suggestAffiliateCode,
} from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { pickClickCampaign, resolveOrderClaim } from "./affiliate-attribution";
import { parseMinorSum } from "./money";

// ---------------------------------------------------------------------------
// Affiliate manager. Money is integer minor units. The ledger is append-only:
// balances are always summed from entries, never stored.

export type AffiliateErrorCode =
  | "not_found"
  | "inactive"
  | "not_enrolled"
  | "code_taken"
  | "has_conversions"
  | "currency_mismatch"
  | "bad_state"
  | "nothing_to_pay"
  | "negative_balance";

export class AffiliateError extends Error {
  readonly code: AffiliateErrorCode;
  /** Structured values for the message, so callers can localise it. */
  readonly details: Record<string, string | number>;

  constructor(
    code: AffiliateErrorCode,
    message: string,
    details: Record<string, string | number> = {},
  ) {
    super(message);
    this.name = "AffiliateError";
    this.code = code;
    this.details = details;
  }
}

type Stamp = { toString(): string };
const iso = (value: Stamp): string => value.toString();

export type AffiliateRuleRecord = {
  id: string;
  campaignId: string;
  type: CommissionType;
  value: number;
  tier: number;
  recurringMonths: number;
};

export type AffiliateCampaignRecord = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  status: "active" | "paused" | "archived";
  attribution: "first" | "last";
  cookieDays: number;
  holdDays: number;
  currency: string;
  rules: AffiliateRuleRecord[];
  affiliateCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AffiliateRecord = {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  code: string;
  status: "pending" | "active" | "suspended";
  payoutMethod: string | null;
  campaignIds: string[];
  clicks: number;
  conversions: number;
  /** One entry per currency the affiliate earned in; never summed across currencies. */
  balances: AffiliateBalance[];
  createdAt: string;
};

export type AffiliateBalance = {
  currency: string;
  pendingMinor: number;
  balanceMinor: number;
  paidMinor: number;
};

export type AffiliateConversionRecord = {
  id: string;
  affiliateId: string;
  affiliateName: string;
  campaignId: string;
  campaignName: string;
  orderRef: string;
  amountMinor: number;
  commissionMinor: number;
  currency: string;
  state: "pending" | "approved" | "reversed";
  approveAt: string;
  createdAt: string;
};

export type AffiliateLedgerRecord = {
  id: string;
  affiliateId: string;
  affiliateName: string;
  conversionId: string | null;
  payoutBatchId: string | null;
  kind: AffiliateLedgerKind;
  amountMinor: number;
  currency: string;
  note: string | null;
  createdAt: string;
};

export type AffiliatePayoutRecord = {
  id: string;
  state: "draft" | "approved" | "paid" | "cancelled";
  totalMinor: number;
  currency: string;
  itemCount: number;
  createdAt: string;
  paidAt: string | null;
};

type PayoutItem = { affiliateId: string; amountMinor: number };

function toPayoutItems(value: unknown): PayoutItem[] {
  if (!Array.isArray(value)) return [];
  const items: PayoutItem[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const affiliateId = record["affiliateId"];
    const amountMinor = record["amountMinor"];
    if (typeof affiliateId === "string" && typeof amountMinor === "number") {
      items.push({ affiliateId, amountMinor });
    }
  }
  return items;
}

// ---------------------------------------------------------------------------
// Campaigns

const campaignFields = [
  "id",
  "workspaceId",
  "name",
  "description",
  "status",
  "attribution",
  "cookieDays",
  "holdDays",
  "currency",
  "createdAt",
  "updatedAt",
] as const;

const ruleFields = [
  "id",
  "campaignId",
  "type",
  "value",
  "tier",
  "recurringMonths",
] as const;

export type AffiliateCampaignInput = {
  name: string;
  description: string | null;
  status: "active" | "paused" | "archived";
  attribution: "first" | "last";
  cookieDays: number;
  holdDays: number;
  currency: string;
  rules: {
    type: CommissionType;
    value: number;
    tier: number;
    recurringMonths: number;
  }[];
};

export async function listAffiliateCampaigns(
  workspaceId: string,
): Promise<AffiliateCampaignRecord[]> {
  const db = getDb();
  const [campaigns, rules, enrollments] = await Promise.all([
    db.orm.public.MarketingAffiliateCampaign.select(...campaignFields)
      .where({ workspaceId })
      .orderBy((c) => c.createdAt.desc())
      .all(),
    db.orm.public.MarketingAffiliateCommissionRule.select(...ruleFields)
      .where({ workspaceId })
      .all(),
    db.orm.public.MarketingAffiliateEnrollment.select("campaignId")
      .where({ workspaceId })
      .all(),
  ]);
  return campaigns.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    status: row.status,
    attribution: row.attribution,
    cookieDays: row.cookieDays,
    holdDays: row.holdDays,
    currency: row.currency,
    rules: rules
      .filter((rule) => rule.campaignId === row.id)
      .sort((a, b) => a.tier - b.tier)
      .map((rule) => ({ ...rule })),
    affiliateCount: enrollments.filter((e) => e.campaignId === row.id).length,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));
}

async function getAffiliateCampaign(
  workspaceId: string,
  id: string,
): Promise<AffiliateCampaignRecord> {
  const found = (await listAffiliateCampaigns(workspaceId)).find(
    (campaign) => campaign.id === id,
  );
  if (!found) {
    throw new AffiliateError("not_found", "This campaign doesn't exist.");
  }
  return found;
}

export async function createAffiliateCampaign(
  workspaceId: string,
  input: AffiliateCampaignInput,
): Promise<AffiliateCampaignRecord> {
  const id = await getDb().transaction(async (tx) => {
    const campaign = await tx.orm.public.MarketingAffiliateCampaign.select(
      "id",
    ).create({
      workspaceId,
      name: asVarchar<160>(input.name),
      description: input.description,
      status: input.status,
      attribution: input.attribution,
      cookieDays: input.cookieDays,
      holdDays: input.holdDays,
      currency: asVarchar<8>(input.currency),
    });
    for (const rule of input.rules) {
      await tx.orm.public.MarketingAffiliateCommissionRule.select("id").create({
        workspaceId,
        campaignId: campaign.id,
        type: rule.type,
        value: rule.value,
        tier: rule.tier,
        recurringMonths: rule.recurringMonths,
      });
    }
    return campaign.id;
  });
  return getAffiliateCampaign(workspaceId, id);
}

export async function updateAffiliateCampaign(
  workspaceId: string,
  id: string,
  patch: Partial<AffiliateCampaignInput>,
): Promise<AffiliateCampaignRecord> {
  const current = await getAffiliateCampaign(workspaceId, id);
  await getDb().transaction(async (tx) => {
    // Conversions and ledger entries are stored in the campaign currency, so
    // it can't change once any exist (it would mix currencies in a balance).
    if (patch.currency !== undefined && patch.currency !== current.currency) {
      const used = await tx.orm.public.MarketingAffiliateConversion.select("id")
        .where({ workspaceId, campaignId: id })
        .first();
      if (used) {
        throw new AffiliateError(
          "has_conversions",
          "This campaign already has conversions, so its currency can't change.",
        );
      }
    }
    await tx.orm.public.MarketingAffiliateCampaign.select("id")
      .where({ id, workspaceId })
      .update({
        ...(patch.name !== undefined
          ? { name: asVarchar<160>(patch.name) }
          : {}),
        ...(patch.description !== undefined
          ? { description: patch.description }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.attribution !== undefined
          ? { attribution: patch.attribution }
          : {}),
        ...(patch.cookieDays !== undefined
          ? { cookieDays: patch.cookieDays }
          : {}),
        ...(patch.holdDays !== undefined ? { holdDays: patch.holdDays } : {}),
        ...(patch.currency !== undefined
          ? { currency: asVarchar<8>(patch.currency) }
          : {}),
      });
    if (patch.rules) {
      await tx.orm.public.MarketingAffiliateCommissionRule.select("id")
        .where({ workspaceId, campaignId: id })
        .delete();
      for (const rule of patch.rules) {
        await tx.orm.public.MarketingAffiliateCommissionRule.select(
          "id",
        ).create({
          workspaceId,
          campaignId: id,
          type: rule.type,
          value: rule.value,
          tier: rule.tier,
          recurringMonths: rule.recurringMonths,
        });
      }
    }
  });
  return getAffiliateCampaign(workspaceId, id);
}

/** Campaigns that already hold conversions can only be archived, never deleted. */
export async function deleteAffiliateCampaign(
  workspaceId: string,
  id: string,
): Promise<void> {
  await getAffiliateCampaign(workspaceId, id);
  const used = await getDb()
    .orm.public.MarketingAffiliateConversion.select("id")
    .where({ workspaceId, campaignId: id })
    .first();
  if (used) {
    throw new AffiliateError(
      "has_conversions",
      "This campaign has conversions, so archive it instead of deleting it.",
    );
  }
  await getDb()
    .orm.public.MarketingAffiliateCampaign.select("id")
    .where({ id, workspaceId })
    .delete();
}

// ---------------------------------------------------------------------------
// Affiliates

const affiliateFields = [
  "id",
  "workspaceId",
  "name",
  "email",
  "code",
  "status",
  "payoutMethod",
  "createdAt",
] as const;

type AffiliateStats = {
  clicks: number;
  conversions: number;
  balances: AffiliateBalance[];
};

/**
 * Folds per-(affiliate, currency) pending commission and ledger sums into
 * one balance per currency. Amounts in different currencies are never added.
 */
export function groupAffiliateBalances(
  pending: readonly { affiliateId: string; currency: string; pendingMinor: number }[],
  ledger: readonly { affiliateId: string; currency: string; balanceMinor: number; paidMinor: number }[],
): Map<string, AffiliateBalance[]> {
  const byAffiliate = new Map<string, Map<string, AffiliateBalance>>();
  const slot = (affiliateId: string, rawCurrency: string): AffiliateBalance => {
    const currency = rawCurrency.toUpperCase();
    let currencies = byAffiliate.get(affiliateId);
    if (!currencies) {
      currencies = new Map();
      byAffiliate.set(affiliateId, currencies);
    }
    let entry = currencies.get(currency);
    if (!entry) {
      entry = { currency, pendingMinor: 0, balanceMinor: 0, paidMinor: 0 };
      currencies.set(currency, entry);
    }
    return entry;
  };
  for (const row of pending) slot(row.affiliateId, row.currency).pendingMinor += row.pendingMinor;
  for (const row of ledger) {
    const entry = slot(row.affiliateId, row.currency);
    entry.balanceMinor += row.balanceMinor;
    entry.paidMinor += row.paidMinor;
  }
  return new Map(
    [...byAffiliate].map(([id, currencies]) => [
      id,
      [...currencies.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    ]),
  );
}

async function affiliateStats(
  workspaceId: string,
): Promise<Map<string, AffiliateStats>> {
  const db = getDb();
  const countsPlan = db.raw.sql`
    SELECT a.id AS id,
      (SELECT count(*)::int FROM marketing_affiliate_referrals r
        WHERE r.affiliate_id = a.id) AS clicks,
      (SELECT count(*)::int FROM marketing_affiliate_conversions c
        WHERE c.affiliate_id = a.id AND c.state <> 'reversed') AS conversions
    FROM marketing_affiliates a
    WHERE a.workspace_id = ${workspaceId}::uuid`
    .returnsRow({
      id: "pg/uuid@1",
      clicks: "pg/int4@1",
      conversions: "pg/int4@1",
    })
    .build();
  const pendingPlan = db.raw.sql`
    SELECT affiliate_id AS affiliate_id, currency AS currency,
      coalesce(sum(commission_minor), 0)::text AS pending
    FROM marketing_affiliate_conversions
    WHERE workspace_id = ${workspaceId}::uuid AND state = 'pending'
    GROUP BY affiliate_id, currency`
    .returnsRow({
      affiliate_id: "pg/uuid@1",
      currency: "pg/text@1",
      pending: "pg/text@1",
    })
    .build();
  const ledgerPlan = db.raw.sql`
    SELECT affiliate_id AS affiliate_id, currency AS currency,
      coalesce(sum(amount_minor), 0)::text AS balance,
      coalesce(-sum(CASE WHEN kind = 'payout' THEN amount_minor END), 0)::text AS paid
    FROM marketing_affiliate_ledger
    WHERE workspace_id = ${workspaceId}::uuid
    GROUP BY affiliate_id, currency`
    .returnsRow({
      affiliate_id: "pg/uuid@1",
      currency: "pg/text@1",
      balance: "pg/text@1",
      paid: "pg/text@1",
    })
    .build();
  const runtime = db.runtime();
  const [counts, pending, ledger] = await Promise.all([
    runtime.query(countsPlan),
    runtime.query(pendingPlan),
    runtime.query(ledgerPlan),
  ]);
  const balances = groupAffiliateBalances(
    pending.map((row) => ({
      affiliateId: row.affiliate_id,
      currency: row.currency,
      pendingMinor: parseMinorSum(row.pending),
    })),
    ledger.map((row) => ({
      affiliateId: row.affiliate_id,
      currency: row.currency,
      balanceMinor: parseMinorSum(row.balance),
      paidMinor: parseMinorSum(row.paid),
    })),
  );
  return new Map(
    counts.map((row) => [
      row.id,
      {
        clicks: row.clicks,
        conversions: row.conversions,
        balances: balances.get(row.id) ?? [],
      },
    ]),
  );
}

export async function listAffiliates(
  workspaceId: string,
): Promise<AffiliateRecord[]> {
  const db = getDb();
  const [rows, enrollments, stats] = await Promise.all([
    db.orm.public.MarketingAffiliate.select(...affiliateFields)
      .where({ workspaceId })
      .orderBy((a) => a.createdAt.desc())
      .all(),
    db.orm.public.MarketingAffiliateEnrollment.select(
      "affiliateId",
      "campaignId",
    )
      .where({ workspaceId })
      .all(),
    affiliateStats(workspaceId),
  ]);
  return rows.map((row) => {
    const own = stats.get(row.id);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      name: row.name,
      email: row.email,
      code: row.code,
      status: row.status,
      payoutMethod: row.payoutMethod,
      campaignIds: enrollments
        .filter((e) => e.affiliateId === row.id)
        .map((e) => e.campaignId),
      clicks: own?.clicks ?? 0,
      conversions: own?.conversions ?? 0,
      balances: own?.balances ?? [],
      createdAt: iso(row.createdAt),
    };
  });
}

async function getAffiliateById(
  workspaceId: string,
  id: string,
): Promise<AffiliateRecord> {
  const found = (await listAffiliates(workspaceId)).find((a) => a.id === id);
  if (!found) throw new AffiliateError("not_found", "This affiliate doesn't exist.");
  return found;
}

async function replaceEnrollments(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  workspaceId: string,
  affiliateId: string,
  campaignIds: string[],
): Promise<void> {
  const valid = await tx.orm.public.MarketingAffiliateCampaign.select("id")
    .where({ workspaceId })
    .all();
  const allowed = new Set(valid.map((row) => row.id));
  await tx.orm.public.MarketingAffiliateEnrollment.select("id")
    .where({ workspaceId, affiliateId })
    .delete();
  for (const campaignId of new Set(campaignIds)) {
    if (!allowed.has(campaignId)) continue;
    await tx.orm.public.MarketingAffiliateEnrollment.select("id").create({
      workspaceId,
      affiliateId,
      campaignId,
    });
  }
}

export async function createAffiliate(
  workspaceId: string,
  input: {
    name: string;
    email: string;
    code?: string | undefined;
    campaignIds: string[];
    status: "pending" | "active" | "suspended";
    payoutMethod: string | null;
  },
): Promise<AffiliateRecord> {
  const db = getDb();
  let code = input.code;
  if (code) {
    const taken = await db.orm.public.MarketingAffiliate.select("id")
      .where({ workspaceId, code })
      .first();
    if (taken) {
      throw new AffiliateError("code_taken", "That affiliate code is taken.");
    }
  } else {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = suggestAffiliateCode(
        input.name,
        crypto.randomUUID().slice(0, 8),
      );
      const taken = await db.orm.public.MarketingAffiliate.select("id")
        .where({ workspaceId, code: candidate })
        .first();
      if (!taken) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new AffiliateError("code_taken", "Couldn't generate a unique code.");
    }
  }
  const finalCode = code;
  const id = await db.transaction(async (tx) => {
    const created = await tx.orm.public.MarketingAffiliate.select("id").create({
      workspaceId,
      name: asVarchar<160>(input.name),
      email: input.email,
      code: asVarchar<40>(finalCode),
      status: input.status,
      payoutMethod: input.payoutMethod,
    });
    await replaceEnrollments(tx, workspaceId, created.id, input.campaignIds);
    return created.id;
  });
  return getAffiliateById(workspaceId, id);
}

export async function updateAffiliate(
  workspaceId: string,
  id: string,
  patch: {
    name?: string | undefined;
    status?: "pending" | "active" | "suspended" | undefined;
    payoutMethod?: string | null | undefined;
    campaignIds?: string[] | undefined;
  },
): Promise<AffiliateRecord> {
  await getAffiliateById(workspaceId, id);
  await getDb().transaction(async (tx) => {
    await tx.orm.public.MarketingAffiliate.select("id")
      .where({ id, workspaceId })
      .update({
        ...(patch.name !== undefined
          ? { name: asVarchar<160>(patch.name) }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.payoutMethod !== undefined
          ? { payoutMethod: patch.payoutMethod }
          : {}),
      });
    if (patch.campaignIds) {
      await replaceEnrollments(tx, workspaceId, id, patch.campaignIds);
    }
  });
  return getAffiliateById(workspaceId, id);
}

// ---------------------------------------------------------------------------
// Referrals (clicks tracked from ?am_id)

/**
 * Records a click for an active affiliate by code. `campaignCode` (the
 * campaign id from the link or the visitor's cookie) picks the campaign the
 * click belongs to; see `pickClickCampaign`. Returns the campaign and its
 * attribution window so the caller can set cookies of that length, or null
 * when the code doesn't match an active affiliate.
 */
export async function recordAffiliateClick(
  workspaceId: string,
  code: string,
  campaignCode: string | null = null,
): Promise<{ affiliateId: string; campaignId: string | null; cookieDays: number } | null> {
  const db = getDb();
  const affiliate = await db.orm.public.MarketingAffiliate.select("id", "status")
    .where({ workspaceId, code })
    .first();
  if (!affiliate || affiliate.status !== "active") return null;
  const enrollments = await db.orm.public.MarketingAffiliateEnrollment.select(
    "campaignId",
  )
    .where({ workspaceId, affiliateId: affiliate.id })
    .all();
  const campaigns = await db.orm.public.MarketingAffiliateCampaign.select(
    "id",
    "status",
    "cookieDays",
  )
    .where({ workspaceId })
    .all();
  const live = campaigns.filter(
    (campaign) =>
      campaign.status === "active" &&
      enrollments.some((e) => e.campaignId === campaign.id),
  );
  const picked = pickClickCampaign(live, campaignCode);
  await db.orm.public.MarketingAffiliateReferral.select("id").create({
    workspaceId,
    affiliateId: affiliate.id,
    campaignId: picked.campaignId,
    source: "click",
  });
  return { affiliateId: affiliate.id, ...picked };
}

export async function listAffiliateReferrals(
  workspaceId: string,
  limit: number,
): Promise<
  {
    id: string;
    affiliateId: string;
    affiliateName: string;
    campaignId: string | null;
    source: "click" | "lead" | "coupon";
    createdAt: string;
  }[]
> {
  const db = getDb();
  const [rows, affiliates] = await Promise.all([
    db.orm.public.MarketingAffiliateReferral.select(
      "id",
      "affiliateId",
      "campaignId",
      "source",
      "createdAt",
    )
      .where({ workspaceId })
      .orderBy((r) => r.createdAt.desc())
      .limit(limit)
      .all(),
    db.orm.public.MarketingAffiliate.select("id", "name")
      .where({ workspaceId })
      .all(),
  ]);
  const names = new Map(affiliates.map((a) => [a.id, a.name]));
  return rows.map((row) => ({
    id: row.id,
    affiliateId: row.affiliateId,
    affiliateName: names.get(row.affiliateId) ?? "",
    campaignId: row.campaignId,
    source: row.source,
    createdAt: iso(row.createdAt),
  }));
}

// ---------------------------------------------------------------------------
// Conversions

type ConversionRow = {
  id: string;
  affiliateId: string;
  campaignId: string;
  orderRef: string;
  amountMinor: number;
  commissionMinor: number;
  currency: string;
  state: "pending" | "approved" | "reversed";
  approveAt: Stamp;
  createdAt: Stamp;
};

const conversionFields = [
  "id",
  "affiliateId",
  "campaignId",
  "orderRef",
  "amountMinor",
  "commissionMinor",
  "currency",
  "state",
  "approveAt",
  "createdAt",
] as const;

async function conversionRecords(
  workspaceId: string,
  rows: ConversionRow[],
): Promise<AffiliateConversionRecord[]> {
  const db = getDb();
  const [affiliates, campaigns] = await Promise.all([
    db.orm.public.MarketingAffiliate.select("id", "name")
      .where({ workspaceId })
      .all(),
    db.orm.public.MarketingAffiliateCampaign.select("id", "name")
      .where({ workspaceId })
      .all(),
  ]);
  const affiliateNames = new Map(affiliates.map((a) => [a.id, a.name]));
  const campaignNames = new Map(campaigns.map((c) => [c.id, c.name]));
  return rows.map((row) => ({
    id: row.id,
    affiliateId: row.affiliateId,
    affiliateName: affiliateNames.get(row.affiliateId) ?? "",
    campaignId: row.campaignId,
    campaignName: campaignNames.get(row.campaignId) ?? "",
    orderRef: row.orderRef,
    amountMinor: row.amountMinor,
    commissionMinor: row.commissionMinor,
    currency: row.currency,
    state: row.state,
    approveAt: iso(row.approveAt),
    createdAt: iso(row.createdAt),
  }));
}

export async function listAffiliateConversions(
  workspaceId: string,
  input: { state?: "pending" | "approved" | "reversed"; limit: number },
): Promise<AffiliateConversionRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingAffiliateConversion.select(...conversionFields)
    .where({ workspaceId, ...(input.state ? { state: input.state } : {}) })
    .orderBy((c) => c.createdAt.desc())
    .limit(input.limit)
    .all();
  return conversionRecords(workspaceId, rows as ConversionRow[]);
}

async function getConversion(
  workspaceId: string,
  id: string,
): Promise<AffiliateConversionRecord> {
  const row = await getDb()
    .orm.public.MarketingAffiliateConversion.select(...conversionFields)
    .where({ id, workspaceId })
    .first();
  if (!row) {
    throw new AffiliateError("not_found", "This conversion doesn't exist.");
  }
  const [record] = await conversionRecords(workspaceId, [row as ConversionRow]);
  if (!record) throw new AffiliateError("not_found", "This conversion doesn't exist.");
  return record;
}

/**
 * Credits a paid order to an affiliate. One commission per order: recording
 * the same order again returns the first conversion untouched, and a second
 * affiliate claiming it is resolved by the campaign attribution model.
 * Currency defaults to the campaign's; a different one is rejected.
 */
export async function recordAffiliateConversion(
  workspaceId: string,
  input: {
    affiliateCode: string;
    campaignId: string;
    orderRef: string;
    amountMinor: number;
    currency?: string;
  },
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<AffiliateConversionRecord> {
  const db = getDb();
  const affiliate = await db.orm.public.MarketingAffiliate.select("id", "status")
    .where({ workspaceId, code: input.affiliateCode })
    .first();
  if (!affiliate) {
    throw new AffiliateError("not_found", "No affiliate has that code.");
  }
  if (affiliate.status !== "active") {
    throw new AffiliateError("inactive", "This affiliate isn't active.");
  }
  const campaign = await getAffiliateCampaign(workspaceId, input.campaignId);
  if (campaign.status !== "active") {
    throw new AffiliateError("inactive", "This campaign isn't active.");
  }
  if (input.currency && input.currency.toUpperCase() !== campaign.currency) {
    const received = input.currency.toUpperCase();
    throw new AffiliateError(
      "currency_mismatch",
      `This campaign pays in ${campaign.currency}, not ${received}.`,
      { expected: campaign.currency, received },
    );
  }
  const enrolled = await db.orm.public.MarketingAffiliateEnrollment.select("id")
    .where({ workspaceId, affiliateId: affiliate.id, campaignId: campaign.id })
    .first();
  if (!enrolled) {
    throw new AffiliateError(
      "not_enrolled",
      "This affiliate isn't enrolled in that campaign.",
    );
  }

  const outcome = await db.transaction(async (tx) => {
    // Serialise claims on one order, then tier counting per affiliate/campaign,
    // always in this order so two requests can't deadlock.
    await advisoryLock(tx, `affiliate-order:${workspaceId}:${input.orderRef}`);
    await advisoryLock(
      tx,
      `affiliate-tier:${workspaceId}:${affiliate.id}:${campaign.id}`,
    );

    const existing = await tx.orm.public.MarketingAffiliateConversion.select(
      "id",
      "affiliateId",
      "state",
    )
      .where({ workspaceId, orderRef: input.orderRef })
      .first();
    if (existing) {
      if (existing.affiliateId === affiliate.id) {
        return { id: existing.id, created: false };
      }
      const latestReferral = async (affiliateId: string) => {
        const rows = await tx.orm.public.MarketingAffiliateReferral.select(
          "createdAt",
          "campaignId",
        )
          .where({ workspaceId, affiliateId })
          .orderBy((r) => r.createdAt.desc())
          .limit(20)
          .all();
        const hit = rows.find(
          (r) => r.campaignId === null || r.campaignId === campaign.id,
        );
        return hit ? hit.createdAt.epochMilliseconds : null;
      };
      const decision = resolveOrderClaim({
        attribution: campaign.attribution,
        existingState: existing.state as "pending" | "approved" | "reversed",
        existingReferralAt: await latestReferral(existing.affiliateId),
        claimantReferralAt: await latestReferral(affiliate.id),
      });
      if (decision === "keep_existing") {
        return { id: existing.id, created: false };
      }
      await tx.orm.public.MarketingAffiliateConversion.select("id")
        .where({ id: existing.id, workspaceId, state: "pending" })
        .delete();
    }

    const prior = await tx.orm.public.MarketingAffiliateConversion.select(
      "id",
      "state",
    )
      .where({
        workspaceId,
        affiliateId: affiliate.id,
        campaignId: campaign.id,
      })
      .all();
    const priorCount = prior.filter((row) => row.state !== "reversed").length;
    const commissionMinor = commissionFor(
      campaign.rules,
      input.amountMinor,
      priorCount,
    );
    const created = await tx.orm.public.MarketingAffiliateConversion.select(
      "id",
    ).create({
      workspaceId,
      affiliateId: affiliate.id,
      campaignId: campaign.id,
      orderRef: input.orderRef,
      amountMinor: input.amountMinor,
      commissionMinor,
      currency: asVarchar<8>(campaign.currency),
      approveAt: now.add({ hours: campaign.holdDays * 24 }),
    });
    return { id: created.id, created: true };
  });

  if (outcome.created && campaign.holdDays === 0) {
    return approveAffiliateConversion(workspaceId, outcome.id);
  }
  return getConversion(workspaceId, outcome.id);
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/**
 * Transaction-scoped advisory lock. Payout building, marking paid and manual
 * adjustments share one per-workspace key so a balance can't be spent twice;
 * conversions take per-order and per-(affiliate, campaign) keys.
 */
async function advisoryLock(tx: Tx, key: string): Promise<void> {
  const plan = getDb().raw
    .sql`SELECT pg_advisory_xact_lock(hashtext(${key})) AS locked`
    .returnsRow({ locked: "pg/text@1" })
    .build();
  await tx.query(plan);
}

const payoutLockKey = (workspaceId: string) => `affiliate-payout:${workspaceId}`;

/** Locks the conversion row so approve/reverse/payout serialize per conversion. */
async function lockConversion(
  tx: Tx,
  workspaceId: string,
  id: string,
): Promise<{ affiliateId: string; commissionMinor: number; currency: string; state: string } | null> {
  const plan = getDb().raw.sql`
    SELECT affiliate_id AS affiliate_id, commission_minor AS commission_minor,
           currency AS currency, state AS state
    FROM marketing_affiliate_conversions
    WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid
    FOR UPDATE`
    .returnsRow({
      affiliate_id: "pg/uuid@1",
      commission_minor: "pg/int4@1",
      currency: "pg/text@1",
      state: "pg/text@1",
    })
    .build();
  const [row] = await tx.query(plan);
  return row
    ? {
        affiliateId: row.affiliate_id,
        commissionMinor: row.commission_minor,
        currency: row.currency,
        state: row.state,
      }
    : null;
}

async function postLedger(
  tx: Tx,
  entry: {
    workspaceId: string;
    affiliateId: string;
    conversionId?: string | null;
    payoutBatchId?: string | null;
    kind: AffiliateLedgerKind;
    magnitudeMinor: number;
    currency: string;
    note?: string | null;
  },
): Promise<void> {
  await tx.orm.public.MarketingAffiliateLedgerEntry.select("id").create({
    workspaceId: entry.workspaceId,
    affiliateId: entry.affiliateId,
    conversionId: entry.conversionId ?? null,
    payoutBatchId: entry.payoutBatchId ?? null,
    kind: entry.kind,
    amountMinor: signedLedgerAmount(entry.kind, entry.magnitudeMinor),
    currency: asVarchar<8>(entry.currency),
    note: entry.note ?? null,
  });
}

/** Moves a pending conversion to approved and posts its accrual, atomically. */
export async function approveAffiliateConversion(
  workspaceId: string,
  id: string,
): Promise<AffiliateConversionRecord> {
  await getDb().transaction(async (tx) => {
    const row = await lockConversion(tx, workspaceId, id);
    if (!row) throw new AffiliateError("not_found", "This conversion doesn't exist.");
    if (row.state === "approved") return;
    if (row.state === "reversed") {
      throw new AffiliateError("bad_state", "A reversed conversion can't be approved.");
    }
    await tx.orm.public.MarketingAffiliateConversion.select("id")
      .where({ id, workspaceId })
      .update({ state: "approved" });
    if (row.commissionMinor > 0) {
      await postLedger(tx, {
        workspaceId,
        affiliateId: row.affiliateId,
        conversionId: id,
        kind: "accrual",
        magnitudeMinor: row.commissionMinor,
        currency: row.currency,
      });
    }
  });
  return getConversion(workspaceId, id);
}

/** Refund: pending conversions just close; approved ones post a reversal. */
export async function reverseAffiliateConversion(
  workspaceId: string,
  id: string,
): Promise<AffiliateConversionRecord> {
  await getDb().transaction(async (tx) => {
    const row = await lockConversion(tx, workspaceId, id);
    if (!row) throw new AffiliateError("not_found", "This conversion doesn't exist.");
    if (row.state === "reversed") return;
    await tx.orm.public.MarketingAffiliateConversion.select("id")
      .where({ id, workspaceId })
      .update({ state: "reversed" });
    if (row.state === "approved" && row.commissionMinor > 0) {
      await postLedger(tx, {
        workspaceId,
        affiliateId: row.affiliateId,
        conversionId: id,
        kind: "reversal",
        magnitudeMinor: row.commissionMinor,
        currency: row.currency,
      });
    }
  });
  return getConversion(workspaceId, id);
}

/**
 * Approves every conversion whose hold window has passed. Safe to call from a
 * scheduler and from reads: approval is idempotent per conversion.
 */
export async function approveDueAffiliateConversions(
  workspaceId?: string,
  limit = 200,
): Promise<number> {
  const db = getDb();
  const plan = workspaceId
    ? db.raw.sql`
        SELECT id AS id, workspace_id AS workspace_id
        FROM marketing_affiliate_conversions
        WHERE state = 'pending' AND approve_at <= now()
          AND workspace_id = ${workspaceId}::uuid
        ORDER BY approve_at ASC LIMIT ${limit}::int`
        .returnsRow({ id: "pg/uuid@1", workspace_id: "pg/uuid@1" })
        .build()
    : db.raw.sql`
        SELECT id AS id, workspace_id AS workspace_id
        FROM marketing_affiliate_conversions
        WHERE state = 'pending' AND approve_at <= now()
        ORDER BY approve_at ASC LIMIT ${limit}::int`
        .returnsRow({ id: "pg/uuid@1", workspace_id: "pg/uuid@1" })
        .build();
  const due = await db.runtime().query(plan);
  let approved = 0;
  for (const row of due) {
    try {
      await approveAffiliateConversion(row.workspace_id, row.id);
      approved += 1;
    } catch {
      // One bad row must not stop the rest; it is retried on the next pass.
    }
  }
  return approved;
}

// ---------------------------------------------------------------------------
// Ledger

export async function listAffiliateLedger(
  workspaceId: string,
  input: { affiliateId?: string | undefined; limit: number },
): Promise<AffiliateLedgerRecord[]> {
  const db = getDb();
  const [rows, affiliates] = await Promise.all([
    db.orm.public.MarketingAffiliateLedgerEntry.select(
      "id",
      "affiliateId",
      "conversionId",
      "payoutBatchId",
      "kind",
      "amountMinor",
      "currency",
      "note",
      "createdAt",
    )
      .where({
        workspaceId,
        ...(input.affiliateId ? { affiliateId: input.affiliateId } : {}),
      })
      .orderBy((l) => l.createdAt.desc())
      .limit(input.limit)
      .all(),
    db.orm.public.MarketingAffiliate.select("id", "name")
      .where({ workspaceId })
      .all(),
  ]);
  const names = new Map(affiliates.map((a) => [a.id, a.name]));
  return rows.map((row) => ({
    id: row.id,
    affiliateId: row.affiliateId,
    affiliateName: names.get(row.affiliateId) ?? "",
    conversionId: row.conversionId,
    payoutBatchId: row.payoutBatchId,
    kind: row.kind,
    amountMinor: row.amountMinor,
    currency: row.currency,
    note: row.note,
    createdAt: iso(row.createdAt),
  }));
}

async function balanceFor(
  tx: Tx,
  workspaceId: string,
  affiliateId: string,
  currency: string,
): Promise<number> {
  const plan = getDb().raw.sql`
    SELECT coalesce(sum(amount_minor), 0)::text AS balance
    FROM marketing_affiliate_ledger
    WHERE workspace_id = ${workspaceId}::uuid
      AND affiliate_id = ${affiliateId}::uuid
      AND currency = ${currency}`
    .returnsRow({ balance: "pg/text@1" })
    .build();
  const [row] = await tx.query(plan);
  return parseMinorSum(row?.balance);
}

export async function adjustAffiliateLedger(
  workspaceId: string,
  input: {
    affiliateId: string;
    currency: string;
    amountMinor: number;
    note: string;
  },
): Promise<AffiliateLedgerRecord> {
  const entryId = await getDb().transaction(async (tx) => {
    // Same key as payout building: the balance check and insert must not
    // interleave with a payout that is spending the same balance.
    await advisoryLock(tx, payoutLockKey(workspaceId));
    const affiliate = await tx.orm.public.MarketingAffiliate.select("id")
      .where({ id: input.affiliateId, workspaceId })
      .first();
    if (!affiliate) {
      throw new AffiliateError("not_found", "This affiliate doesn't exist.");
    }
    const balance = await balanceFor(
      tx,
      workspaceId,
      input.affiliateId,
      input.currency,
    );
    if (balance + input.amountMinor < 0) {
      throw new AffiliateError(
        "negative_balance",
        "That adjustment would make the balance negative.",
      );
    }
    const created = await tx.orm.public.MarketingAffiliateLedgerEntry.select(
      "id",
    ).create({
      workspaceId,
      affiliateId: input.affiliateId,
      kind: "adjustment",
      amountMinor: signedLedgerAmount("adjustment", input.amountMinor),
      currency: asVarchar<8>(input.currency),
      note: input.note,
    });
    return created.id;
  });
  const [entry] = (
    await listAffiliateLedger(workspaceId, {
      affiliateId: input.affiliateId,
      limit: 50,
    })
  ).filter((row) => row.id === entryId);
  if (!entry) throw new AffiliateError("not_found", "The entry wasn't saved.");
  return entry;
}

// ---------------------------------------------------------------------------
// Payout batches (a manual workflow: marking paid records that the money went
// out through your own bank or payment tool; it does not move money itself)

type PayoutRow = {
  id: string;
  state: "draft" | "approved" | "paid" | "cancelled";
  totalMinor: number;
  currency: string;
  items: unknown;
  createdAt: Stamp;
  paidAt: Stamp | null;
};

const payoutFields = [
  "id",
  "state",
  "totalMinor",
  "currency",
  "items",
  "createdAt",
  "paidAt",
] as const;

function toPayoutRecord(row: PayoutRow): AffiliatePayoutRecord {
  return {
    id: row.id,
    state: row.state,
    totalMinor: row.totalMinor,
    currency: row.currency,
    itemCount: toPayoutItems(row.items).length,
    createdAt: iso(row.createdAt),
    paidAt: row.paidAt ? iso(row.paidAt) : null,
  };
}

export async function listAffiliatePayouts(
  workspaceId: string,
): Promise<AffiliatePayoutRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingAffiliatePayoutBatch.select(...payoutFields)
    .where({ workspaceId })
    .orderBy((p) => p.createdAt.desc())
    .all();
  return rows.map((row) => toPayoutRecord(row as PayoutRow));
}

async function getPayout(
  workspaceId: string,
  id: string,
): Promise<AffiliatePayoutRecord> {
  const row = await getDb()
    .orm.public.MarketingAffiliatePayoutBatch.select(...payoutFields)
    .where({ id, workspaceId })
    .first();
  if (!row) throw new AffiliateError("not_found", "This payout batch doesn't exist.");
  return toPayoutRecord(row as PayoutRow);
}

export async function createAffiliatePayoutBatch(
  workspaceId: string,
  input: { currency: string; minimumMinor: number },
): Promise<AffiliatePayoutRecord> {
  const id = await getDb().transaction(async (tx) => {
    // One batch builder per workspace at a time, so two clicks can't both
    // claim the same balances.
    await advisoryLock(tx, payoutLockKey(workspaceId));

    const balances = getDb().raw.sql`
      SELECT affiliate_id AS affiliate_id, sum(amount_minor)::text AS balance
      FROM marketing_affiliate_ledger
      WHERE workspace_id = ${workspaceId}::uuid AND currency = ${input.currency}
      GROUP BY affiliate_id`
      .returnsRow({ affiliate_id: "pg/uuid@1", balance: "pg/text@1" })
      .build();
    const rows = await tx.query(balances);

    const open = await tx.orm.public.MarketingAffiliatePayoutBatch.select(
      "state",
      "currency",
      "items",
    )
      .where({ workspaceId })
      .all();
    const committed = new Map<string, number>();
    for (const batch of open) {
      if (batch.currency !== input.currency) continue;
      if (batch.state !== "draft" && batch.state !== "approved") continue;
      for (const item of toPayoutItems(batch.items)) {
        committed.set(
          item.affiliateId,
          (committed.get(item.affiliateId) ?? 0) + item.amountMinor,
        );
      }
    }
    const active = new Set(
      (
        await tx.orm.public.MarketingAffiliate.select("id", "status")
          .where({ workspaceId })
          .all()
      )
        .filter((affiliate) => affiliate.status !== "suspended")
        .map((affiliate) => affiliate.id),
    );
    const items: PayoutItem[] = rows
      .map((row) => ({
        affiliateId: row.affiliate_id,
        amountMinor: parseMinorSum(row.balance) - (committed.get(row.affiliate_id) ?? 0),
      }))
      .filter(
        (item) =>
          active.has(item.affiliateId) &&
          item.amountMinor > 0 &&
          item.amountMinor >= input.minimumMinor,
      );
    if (items.length === 0) {
      throw new AffiliateError(
        "nothing_to_pay",
        "No affiliate has reached the minimum payout.",
      );
    }
    const created = await tx.orm.public.MarketingAffiliatePayoutBatch.select(
      "id",
    ).create({
      workspaceId,
      currency: asVarchar<8>(input.currency),
      items: items as never,
      totalMinor: items.reduce((sum, item) => sum + item.amountMinor, 0),
    });
    return created.id;
  });
  return getPayout(workspaceId, id);
}

async function lockBatch(tx: Tx, workspaceId: string, id: string) {
  const plan = getDb().raw.sql`
    SELECT state AS state, currency AS currency
    FROM marketing_affiliate_payout_batches
    WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid
    FOR UPDATE`
    .returnsRow({ state: "pg/text@1", currency: "pg/text@1" })
    .build();
  const [row] = await tx.query(plan);
  if (!row) throw new AffiliateError("not_found", "This payout batch doesn't exist.");
  return row;
}

export async function approveAffiliatePayout(
  workspaceId: string,
  id: string,
): Promise<AffiliatePayoutRecord> {
  await getDb().transaction(async (tx) => {
    const batch = await lockBatch(tx, workspaceId, id);
    if (batch.state === "approved") return;
    if (batch.state !== "draft") {
      throw new AffiliateError("bad_state", "Only a draft batch can be approved.");
    }
    await tx.orm.public.MarketingAffiliatePayoutBatch.select("id")
      .where({ id, workspaceId })
      .update({ state: "approved" });
  });
  return getPayout(workspaceId, id);
}

export async function cancelAffiliatePayout(
  workspaceId: string,
  id: string,
): Promise<AffiliatePayoutRecord> {
  await getDb().transaction(async (tx) => {
    const batch = await lockBatch(tx, workspaceId, id);
    if (batch.state === "cancelled") return;
    if (batch.state !== "draft" && batch.state !== "approved") {
      throw new AffiliateError("bad_state", "A paid batch can't be cancelled.");
    }
    await tx.orm.public.MarketingAffiliatePayoutBatch.select("id")
      .where({ id, workspaceId })
      .update({ state: "cancelled" });
  });
  return getPayout(workspaceId, id);
}

/** Posts one payout entry per item, then closes the batch, in one transaction. */
export async function markAffiliatePayoutPaid(
  workspaceId: string,
  id: string,
): Promise<AffiliatePayoutRecord> {
  await getDb().transaction(async (tx) => {
    await advisoryLock(tx, payoutLockKey(workspaceId));
    const batch = await lockBatch(tx, workspaceId, id);
    if (batch.state === "paid") return;
    if (batch.state !== "approved") {
      throw new AffiliateError("bad_state", "Approve the batch before marking it paid.");
    }
    const row = await tx.orm.public.MarketingAffiliatePayoutBatch.select("items")
      .where({ id, workspaceId })
      .first();
    for (const item of toPayoutItems(row?.items)) {
      const balance = await balanceFor(
        tx,
        workspaceId,
        item.affiliateId,
        batch.currency,
      );
      if (balance < item.amountMinor) {
        throw new AffiliateError(
          "negative_balance",
          "A balance changed since this batch was created. Cancel it and create a new one.",
        );
      }
      await postLedger(tx, {
        workspaceId,
        affiliateId: item.affiliateId,
        payoutBatchId: id,
        kind: "payout",
        magnitudeMinor: item.amountMinor,
        currency: batch.currency,
      });
    }
    await tx.orm.public.MarketingAffiliatePayoutBatch.select("id")
      .where({ id, workspaceId })
      .update({ state: "paid", paidAt: Temporal.Now.instant() });
  });
  return getPayout(workspaceId, id);
}

// ---------------------------------------------------------------------------
// Overview

export async function getAffiliateOverview(workspaceId: string): Promise<{
  activeCampaigns: number;
  affiliates: number;
  clicks: number;
  conversions: number;
  totals: {
    currency: string;
    pendingMinor: number;
    balanceMinor: number;
    paidMinor: number;
  }[];
}> {
  const db = getDb();
  const [campaigns, affiliates, stats] = await Promise.all([
    db.orm.public.MarketingAffiliateCampaign.select("status")
      .where({ workspaceId })
      .all(),
    db.orm.public.MarketingAffiliate.select("id")
      .where({ workspaceId })
      .all(),
    affiliateStats(workspaceId),
  ]);
  const totalsPlan = db.raw.sql`
    SELECT currency AS currency,
      coalesce(sum(CASE WHEN state = 'pending' THEN commission_minor END), 0)::text AS pending
    FROM marketing_affiliate_conversions
    WHERE workspace_id = ${workspaceId}::uuid
    GROUP BY currency`
    .returnsRow({ currency: "pg/text@1", pending: "pg/text@1" })
    .build();
  const ledgerPlan = db.raw.sql`
    SELECT currency AS currency,
      coalesce(sum(amount_minor), 0)::text AS balance,
      coalesce(-sum(CASE WHEN kind = 'payout' THEN amount_minor END), 0)::text AS paid
    FROM marketing_affiliate_ledger
    WHERE workspace_id = ${workspaceId}::uuid
    GROUP BY currency`
    .returnsRow({
      currency: "pg/text@1",
      balance: "pg/text@1",
      paid: "pg/text@1",
    })
    .build();
  const [pending, ledger] = await Promise.all([
    db.runtime().query(totalsPlan),
    db.runtime().query(ledgerPlan),
  ]);
  const byCurrency = new Map<
    string,
    { currency: string; pendingMinor: number; balanceMinor: number; paidMinor: number }
  >();
  const slot = (currency: string) => {
    let entry = byCurrency.get(currency);
    if (!entry) {
      entry = { currency, pendingMinor: 0, balanceMinor: 0, paidMinor: 0 };
      byCurrency.set(currency, entry);
    }
    return entry;
  };
  for (const row of pending) slot(row.currency).pendingMinor = parseMinorSum(row.pending);
  for (const row of ledger) {
    const entry = slot(row.currency);
    entry.balanceMinor = parseMinorSum(row.balance);
    entry.paidMinor = parseMinorSum(row.paid);
  }
  let clicks = 0;
  let conversions = 0;
  for (const value of stats.values()) {
    clicks += value.clicks;
    conversions += value.conversions;
  }
  return {
    activeCampaigns: campaigns.filter((c) => c.status === "active").length,
    affiliates: affiliates.length,
    clicks,
    conversions,
    totals: [...byCurrency.values()],
  };
}
