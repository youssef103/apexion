import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { featureDisabledErrors } from "../errors";
import {
  adConversionSchema,
  adPixelSchema,
  adRoiSchema,
  createAdPixelSchema,
  recordAdConversionSchema,
} from "../schemas/marketing-ads-roi";
import {
  adjustAffiliateLedgerSchema,
  affiliateCampaignSchema,
  affiliateConversionSchema,
  affiliateConversionStateSchema,
  affiliateLedgerEntrySchema,
  affiliateOverviewSchema,
  affiliatePayoutBatchSchema,
  affiliateReferralSchema,
  affiliateSchema,
  createAffiliateCampaignSchema,
  createAffiliatePayoutBatchSchema,
  createAffiliateSchema,
  recordAffiliateConversionSchema,
  updateAffiliateCampaignSchema,
  updateAffiliateSchema,
} from "../schemas/marketing-affiliates";

const tag = "Marketing";
const errors = featureDisabledErrors;
const id = z.object({ id: z.uuid() });
const ok = z.object({ success: z.boolean() });
const limit = z.object({
  limit: z.number().int().min(1).max(500).default(100),
});

function route<TIn extends z.ZodType, TOut extends z.ZodType>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: `/${string}`,
  summary: string,
  input: TIn,
  output: TOut,
) {
  return oc
    .errors(errors)
    .meta(openapi({ method, path, summary, tags: [tag] }))
    .input(input)
    .output(output);
}

/** Affiliate manager: guarded by the `affiliates` feature flag. */
export const affiliatesContract = {
  overview: route(
    "GET",
    "/marketing/affiliates/overview",
    "Affiliate program totals",
    z.object({}),
    affiliateOverviewSchema,
  ),
  campaigns: {
    list: route(
      "GET",
      "/marketing/affiliates/campaigns",
      "List affiliate campaigns",
      z.object({}),
      z.array(affiliateCampaignSchema),
    ),
    create: route(
      "POST",
      "/marketing/affiliates/campaigns",
      "Create an affiliate campaign",
      createAffiliateCampaignSchema,
      affiliateCampaignSchema,
    ),
    update: route(
      "PUT",
      "/marketing/affiliates/campaigns/{id}",
      "Update an affiliate campaign",
      updateAffiliateCampaignSchema,
      affiliateCampaignSchema,
    ),
    remove: route(
      "DELETE",
      "/marketing/affiliates/campaigns/{id}",
      "Delete an affiliate campaign",
      id,
      ok,
    ),
  },
  affiliates: {
    list: route(
      "GET",
      "/marketing/affiliates/members",
      "List affiliates",
      z.object({}),
      z.array(affiliateSchema),
    ),
    create: route(
      "POST",
      "/marketing/affiliates/members",
      "Add an affiliate",
      createAffiliateSchema,
      affiliateSchema,
    ),
    update: route(
      "PUT",
      "/marketing/affiliates/members/{id}",
      "Update an affiliate",
      updateAffiliateSchema,
      affiliateSchema,
    ),
  },
  referrals: {
    list: route(
      "GET",
      "/marketing/affiliates/referrals",
      "List recent referrals",
      limit,
      z.array(affiliateReferralSchema),
    ),
  },
  conversions: {
    list: route(
      "GET",
      "/marketing/affiliates/conversions",
      "List affiliate conversions",
      z.object({
        state: affiliateConversionStateSchema.optional(),
        limit: limit.shape.limit,
      }),
      z.array(affiliateConversionSchema),
    ),
    record: route(
      "POST",
      "/marketing/affiliates/conversions",
      "Record a paid order against an affiliate",
      recordAffiliateConversionSchema,
      affiliateConversionSchema,
    ),
    approve: route(
      "POST",
      "/marketing/affiliates/conversions/{id}/approve",
      "Approve a conversion and post its commission",
      id,
      affiliateConversionSchema,
    ),
    reverse: route(
      "POST",
      "/marketing/affiliates/conversions/{id}/reverse",
      "Reverse a conversion (refund)",
      id,
      affiliateConversionSchema,
    ),
  },
  ledger: {
    list: route(
      "GET",
      "/marketing/affiliates/ledger",
      "List ledger entries",
      z.object({
        affiliateId: z.uuid().optional(),
        limit: limit.shape.limit,
      }),
      z.array(affiliateLedgerEntrySchema),
    ),
    adjust: route(
      "POST",
      "/marketing/affiliates/ledger/adjustments",
      "Post a manual ledger adjustment",
      adjustAffiliateLedgerSchema,
      affiliateLedgerEntrySchema,
    ),
  },
  payouts: {
    list: route(
      "GET",
      "/marketing/affiliates/payouts",
      "List payout batches",
      z.object({}),
      z.array(affiliatePayoutBatchSchema),
    ),
    create: route(
      "POST",
      "/marketing/affiliates/payouts",
      "Create a draft payout batch from current balances",
      createAffiliatePayoutBatchSchema,
      affiliatePayoutBatchSchema,
    ),
    approve: route(
      "POST",
      "/marketing/affiliates/payouts/{id}/approve",
      "Approve a draft payout batch",
      id,
      affiliatePayoutBatchSchema,
    ),
    markPaid: route(
      "POST",
      "/marketing/affiliates/payouts/{id}/paid",
      "Mark an approved batch paid and post the payout entries",
      id,
      affiliatePayoutBatchSchema,
    ),
    cancel: route(
      "POST",
      "/marketing/affiliates/payouts/{id}/cancel",
      "Cancel a draft or approved batch",
      id,
      affiliatePayoutBatchSchema,
    ),
  },
};

/** Ad manager additions: pixels, server-side conversions and ROI. */
export const adGrowthContract = {
  pixels: {
    list: route(
      "GET",
      "/marketing/ads/pixels",
      "List ad pixels",
      z.object({}),
      z.array(adPixelSchema),
    ),
    create: route(
      "POST",
      "/marketing/ads/pixels",
      "Register an ad pixel",
      createAdPixelSchema,
      adPixelSchema,
    ),
    remove: route(
      "DELETE",
      "/marketing/ads/pixels/{id}",
      "Remove an ad pixel",
      id,
      ok,
    ),
  },
  conversions: {
    list: route(
      "GET",
      "/marketing/ads/conversions",
      "List server-side conversion events",
      limit,
      z.array(adConversionSchema),
    ),
    record: route(
      "POST",
      "/marketing/ads/conversions",
      "Record a consent-gated conversion event",
      recordAdConversionSchema,
      adConversionSchema,
    ),
  },
  roi: route(
    "GET",
    "/marketing/ads/roi",
    "Spend, revenue and ROAS per campaign",
    z.object({}),
    adRoiSchema,
  ),
};
