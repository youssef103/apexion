import * as z from "zod";

// ---------------------------------------------------------------------------
// Affiliate manager (docs 18-marketing: 02 §5, 03 §5, 06 task 28)
//
// Money is always an integer in minor units (cents). Percentages are basis
// points (1000 = 10%). The ledger is append-only: a balance is the sum of its
// entries and nothing is ever updated in place.

const idSchema = z.string().uuid();
const minorSchema = z.number().int().min(0).max(2_000_000_000);
const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code");

export const affiliateCampaignStatusSchema = z.enum([
  "active",
  "paused",
  "archived",
]);
export const affiliateAttributionSchema = z.enum(["first", "last"]);
export const commissionTypeSchema = z.enum(["percent", "fixed"]);
export const affiliateStatusSchema = z.enum([
  "pending",
  "active",
  "suspended",
]);
export const affiliateConversionStateSchema = z.enum([
  "pending",
  "approved",
  "reversed",
]);
export const affiliateLedgerKindSchema = z.enum([
  "accrual",
  "reversal",
  "payout",
  "adjustment",
]);
export const affiliatePayoutStateSchema = z.enum([
  "draft",
  "approved",
  "paid",
  "cancelled",
]);

export type AffiliateLedgerKind = z.infer<typeof affiliateLedgerKindSchema>;
export type CommissionType = z.infer<typeof commissionTypeSchema>;

// ---------------------------------------------------------------------------
// Commission rules

export const commissionRuleInputSchema = z
  .object({
    type: commissionTypeSchema,
    /** Percent: basis points (0..10000). Fixed: minor units. */
    value: minorSchema,
    /** Rule applies once the affiliate has `tier - 1` prior conversions. */
    tier: z.number().int().min(1).max(10).default(1),
    /** 0 = one-time. Stored for subscription programs; see handoff notes. */
    recurringMonths: z.number().int().min(0).max(120).default(0),
  })
  .refine((rule) => rule.type !== "percent" || rule.value <= 10_000, {
    message: "A percentage can't exceed 100%.",
    path: ["value"],
  });

export const commissionRuleSchema = z.object({
  id: idSchema,
  campaignId: idSchema,
  type: commissionTypeSchema,
  value: z.number().int(),
  tier: z.number().int(),
  recurringMonths: z.number().int(),
});
export type CommissionRule = z.infer<typeof commissionRuleSchema>;

// ---------------------------------------------------------------------------
// Campaigns

export const affiliateCampaignSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  description: z.string().nullable(),
  status: affiliateCampaignStatusSchema,
  attribution: affiliateAttributionSchema,
  cookieDays: z.number().int(),
  holdDays: z.number().int(),
  currency: z.string(),
  rules: z.array(commissionRuleSchema),
  affiliateCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AffiliateCampaign = z.infer<typeof affiliateCampaignSchema>;

export const createAffiliateCampaignSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable().default(null),
  status: affiliateCampaignStatusSchema.default("active"),
  attribution: affiliateAttributionSchema.default("last"),
  cookieDays: z.number().int().min(1).max(365).default(30),
  holdDays: z.number().int().min(0).max(365).default(30),
  currency: currencySchema.default("USD"),
  rules: z.array(commissionRuleInputSchema).min(1).max(10),
});
export const updateAffiliateCampaignSchema = createAffiliateCampaignSchema
  .partial()
  .extend({ id: idSchema });

// ---------------------------------------------------------------------------
// Affiliates

export const affiliateBalanceSchema = z.object({
  currency: z.string(),
  /** Pending commission still inside the hold window. Not yet in the ledger. */
  pendingMinor: z.number().int(),
  /** Sum of the ledger: approved commission minus reversals and payouts. */
  balanceMinor: z.number().int(),
  paidMinor: z.number().int(),
});
export type AffiliateBalance = z.infer<typeof affiliateBalanceSchema>;

export const affiliateSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  email: z.string(),
  code: z.string(),
  status: affiliateStatusSchema,
  payoutMethod: z.string().nullable(),
  campaignIds: z.array(idSchema),
  clicks: z.number().int(),
  conversions: z.number().int(),
  /** One entry per currency; amounts in different currencies are never summed. */
  balances: z.array(affiliateBalanceSchema),
  createdAt: z.string(),
});
export type Affiliate = z.infer<typeof affiliateSchema>;

export const affiliateCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{2,39}$/, "Use 3-40 letters, digits, - or _");

export const createAffiliateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.email().max(254),
  code: affiliateCodeSchema.optional(),
  campaignIds: z.array(idSchema).max(50).default([]),
  status: affiliateStatusSchema.default("active"),
  payoutMethod: z.string().trim().max(160).nullable().default(null),
});
export const updateAffiliateSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(160).optional(),
  status: affiliateStatusSchema.optional(),
  payoutMethod: z.string().trim().max(160).nullable().optional(),
  campaignIds: z.array(idSchema).max(50).optional(),
});

// ---------------------------------------------------------------------------
// Referrals, conversions

export const affiliateReferralSchema = z.object({
  id: idSchema,
  affiliateId: idSchema,
  affiliateName: z.string(),
  campaignId: idSchema.nullable(),
  source: z.enum(["click", "lead", "coupon"]),
  createdAt: z.string(),
});
export type AffiliateReferral = z.infer<typeof affiliateReferralSchema>;

export const affiliateConversionSchema = z.object({
  id: idSchema,
  affiliateId: idSchema,
  affiliateName: z.string(),
  campaignId: idSchema,
  campaignName: z.string(),
  orderRef: z.string(),
  amountMinor: z.number().int(),
  commissionMinor: z.number().int(),
  currency: z.string(),
  state: affiliateConversionStateSchema,
  approveAt: z.string(),
  createdAt: z.string(),
});
export type AffiliateConversion = z.infer<typeof affiliateConversionSchema>;

export const recordAffiliateConversionSchema = z.object({
  /** Either the affiliate code (from the cookie / coupon) or the id. */
  affiliateCode: affiliateCodeSchema,
  campaignId: idSchema,
  /** The paying order's id in the commerce system; makes recording idempotent. */
  orderRef: z.string().trim().min(1).max(200),
  amountMinor: z.number().int().min(1).max(2_000_000_000),
  currency: currencySchema.optional(),
});

// ---------------------------------------------------------------------------
// Ledger and payouts

export const affiliateLedgerEntrySchema = z.object({
  id: idSchema,
  affiliateId: idSchema,
  affiliateName: z.string(),
  conversionId: idSchema.nullable(),
  payoutBatchId: idSchema.nullable(),
  kind: affiliateLedgerKindSchema,
  /** Signed: accruals are positive, reversals and payouts negative. */
  amountMinor: z.number().int(),
  currency: z.string(),
  note: z.string().nullable(),
  createdAt: z.string(),
});
export type AffiliateLedgerEntry = z.infer<typeof affiliateLedgerEntrySchema>;

export const affiliatePayoutBatchSchema = z.object({
  id: idSchema,
  state: affiliatePayoutStateSchema,
  totalMinor: z.number().int(),
  currency: z.string(),
  itemCount: z.number().int(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
});
export type AffiliatePayoutBatch = z.infer<typeof affiliatePayoutBatchSchema>;

export const createAffiliatePayoutBatchSchema = z.object({
  currency: currencySchema.default("USD"),
  /** Affiliates below this balance are left for the next batch. */
  minimumMinor: minorSchema.default(1000),
});

export const adjustAffiliateLedgerSchema = z.object({
  affiliateId: idSchema,
  currency: currencySchema.default("USD"),
  amountMinor: z
    .number()
    .int()
    .min(-2_000_000_000)
    .max(2_000_000_000)
    .refine((value) => value !== 0, "An adjustment can't be zero."),
  note: z.string().trim().min(1).max(300),
});

export const affiliateOverviewSchema = z.object({
  activeCampaigns: z.number().int(),
  affiliates: z.number().int(),
  clicks: z.number().int(),
  conversions: z.number().int(),
  totals: z.array(
    z.object({
      currency: z.string(),
      pendingMinor: z.number().int(),
      balanceMinor: z.number().int(),
      paidMinor: z.number().int(),
    }),
  ),
});
export type AffiliateOverview = z.infer<typeof affiliateOverviewSchema>;

// ---------------------------------------------------------------------------
// Pure money logic (shared by the server and its tests)

export type CommissionRuleLike = {
  type: CommissionType;
  value: number;
  tier: number;
};

/**
 * Picks the highest tier the affiliate has reached (`tier - 1` prior
 * conversions) and computes the commission in minor units, rounding down so
 * the program never pays more than the rule says.
 */
export function commissionFor(
  rules: readonly CommissionRuleLike[],
  amountMinor: number,
  priorConversions: number,
): number {
  if (amountMinor <= 0 || rules.length === 0) return 0;
  const reached = rules
    .filter((rule) => rule.tier - 1 <= priorConversions)
    .sort((a, b) => b.tier - a.tier);
  const rule = reached[0] ?? [...rules].sort((a, b) => a.tier - b.tier)[0];
  if (!rule) return 0;
  const raw =
    rule.type === "percent"
      ? Math.floor((amountMinor * rule.value) / 10_000)
      : rule.value;
  return Math.max(0, Math.min(raw, amountMinor));
}

/** The signed ledger amount for an entry, so callers can't flip a sign. */
export function signedLedgerAmount(
  kind: AffiliateLedgerKind,
  magnitudeMinor: number,
): number {
  const magnitude = Math.abs(Math.trunc(magnitudeMinor));
  switch (kind) {
    case "accrual":
      return magnitude;
    case "reversal":
    case "payout":
      return -magnitude;
    case "adjustment":
      return Math.trunc(magnitudeMinor);
  }
}

/** Balance invariant: the sum of every entry, never a stored counter. */
export function ledgerBalance(
  entries: readonly { amountMinor: number }[],
): number {
  return entries.reduce((sum, entry) => sum + entry.amountMinor, 0);
}

/** Generates a short, unambiguous affiliate code from a name. */
export function suggestAffiliateCode(name: string, salt: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 12);
  const tail = salt.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 4);
  return `${base || "aff"}${tail}`.slice(0, 40).padEnd(3, "x");
}
