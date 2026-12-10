import "server-only";
import {
  AffiliateError,
  adjustAffiliateLedger as raw_adjustAffiliateLedger,
  approveAffiliateConversion as raw_approveAffiliateConversion,
  approveAffiliatePayout as raw_approveAffiliatePayout,
  approveDueAffiliateConversions as raw_approveDueAffiliateConversions,
  cancelAffiliatePayout as raw_cancelAffiliatePayout,
  createAffiliate as raw_createAffiliate,
  createAffiliateCampaign as raw_createAffiliateCampaign,
  createAffiliatePayoutBatch as raw_createAffiliatePayoutBatch,
  deleteAffiliateCampaign as raw_deleteAffiliateCampaign,
  getAffiliateOverview as raw_getAffiliateOverview,
  listAffiliateCampaigns as raw_listAffiliateCampaigns,
  listAffiliateConversions as raw_listAffiliateConversions,
  listAffiliateLedger as raw_listAffiliateLedger,
  listAffiliatePayouts as raw_listAffiliatePayouts,
  listAffiliateReferrals as raw_listAffiliateReferrals,
  listAffiliates as raw_listAffiliates,
  markAffiliatePayoutPaid as raw_markAffiliatePayoutPaid,
  recordAffiliateConversion as raw_recordAffiliateConversion,
  reverseAffiliateConversion as raw_reverseAffiliateConversion,
  updateAffiliate as raw_updateAffiliate,
  updateAffiliateCampaign as raw_updateAffiliateCampaign,
} from "@systemcraft/db";
import { ORPCError } from "@orpc/server";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { localizedError } from "./localized-errors";

const FLAG = "affiliates";

/** Domain errors become typed HTTP errors so the UI can show their message. */
async function toOrpc(error: unknown): Promise<unknown> {
  if (error instanceof AffiliateError) {
    if (error.code === "currency_mismatch") {
      const { expected = "", received = "" } = error.details;
      return localizedError("BAD_REQUEST", "currencyMismatch", error.message, {
        expected,
        received,
      });
    }
    const status =
      error.code === "not_found"
        ? "NOT_FOUND"
        : error.code === "code_taken" || error.code === "has_conversions"
          ? "CONFLICT"
          : "BAD_REQUEST";
    return new ORPCError(status, { message: error.message });
  }
  return error;
}

function wrap<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    try {
      return await fn(...args);
    } catch (error) {
      throw await toOrpc(error);
    }
  };
}

const adjustAffiliateLedger = wrap(raw_adjustAffiliateLedger);
const approveAffiliateConversion = wrap(raw_approveAffiliateConversion);
const approveAffiliatePayout = wrap(raw_approveAffiliatePayout);
const approveDueAffiliateConversions = wrap(raw_approveDueAffiliateConversions);
const cancelAffiliatePayout = wrap(raw_cancelAffiliatePayout);
const createAffiliate = wrap(raw_createAffiliate);
const createAffiliateCampaign = wrap(raw_createAffiliateCampaign);
const createAffiliatePayoutBatch = wrap(raw_createAffiliatePayoutBatch);
const deleteAffiliateCampaign = wrap(raw_deleteAffiliateCampaign);
const getAffiliateOverview = wrap(raw_getAffiliateOverview);
const listAffiliateCampaigns = wrap(raw_listAffiliateCampaigns);
const listAffiliateConversions = wrap(raw_listAffiliateConversions);
const listAffiliateLedger = wrap(raw_listAffiliateLedger);
const listAffiliatePayouts = wrap(raw_listAffiliatePayouts);
const listAffiliateReferrals = wrap(raw_listAffiliateReferrals);
const listAffiliates = wrap(raw_listAffiliates);
const markAffiliatePayoutPaid = wrap(raw_markAffiliatePayoutPaid);
const recordAffiliateConversion = wrap(raw_recordAffiliateConversion);
const reverseAffiliateConversion = wrap(raw_reverseAffiliateConversion);
const updateAffiliate = wrap(raw_updateAffiliate);
const updateAffiliateCampaign = wrap(raw_updateAffiliateCampaign);

/** Conversions past their hold window are approved lazily on every read, so
 * balances are right even when no scheduler is running. Idempotent. */
async function settleDue(workspaceId: string): Promise<void> {
  try {
    await approveDueAffiliateConversions(workspaceId);
  } catch {
    // Reads must not fail because settlement did; the next pass retries.
  }
}

const p = ownerProcedure.marketing.affiliates;

export const overview = p.overview.handler(async ({ context }) => {
  assertFeature(context.workspaceFeatures, FLAG);
  await settleDue(context.workspaceId);
  return getAffiliateOverview(context.workspaceId);
});

export const campaigns = {
  list: p.campaigns.list.handler(({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listAffiliateCampaigns(context.workspaceId);
  }),
  create: p.campaigns.create.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return createAffiliateCampaign(context.workspaceId, input);
  }),
  update: p.campaigns.update.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    return updateAffiliateCampaign(context.workspaceId, id, patch);
  }),
  remove: p.campaigns.remove.handler(async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    await deleteAffiliateCampaign(context.workspaceId, input.id);
    return { success: true };
  }),
};

export const affiliates = {
  list: p.affiliates.list.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    await settleDue(context.workspaceId);
    return listAffiliates(context.workspaceId);
  }),
  create: p.affiliates.create.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return createAffiliate(context.workspaceId, input);
  }),
  update: p.affiliates.update.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    return updateAffiliate(context.workspaceId, id, patch);
  }),
};

export const referrals = {
  list: p.referrals.list.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listAffiliateReferrals(context.workspaceId, input.limit);
  }),
};

export const conversions = {
  list: p.conversions.list.handler(async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    await settleDue(context.workspaceId);
    return listAffiliateConversions(context.workspaceId, {
      limit: input.limit,
      ...(input.state ? { state: input.state } : {}),
    });
  }),
  record: p.conversions.record.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return recordAffiliateConversion(context.workspaceId, input);
  }),
  approve: p.conversions.approve.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return approveAffiliateConversion(context.workspaceId, input.id);
  }),
  reverse: p.conversions.reverse.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return reverseAffiliateConversion(context.workspaceId, input.id);
  }),
};

export const ledger = {
  list: p.ledger.list.handler(async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    await settleDue(context.workspaceId);
    return listAffiliateLedger(context.workspaceId, input);
  }),
  adjust: p.ledger.adjust.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return adjustAffiliateLedger(context.workspaceId, input);
  }),
};

export const payouts = {
  list: p.payouts.list.handler(({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listAffiliatePayouts(context.workspaceId);
  }),
  create: p.payouts.create.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return createAffiliatePayoutBatch(context.workspaceId, input);
  }),
  approve: p.payouts.approve.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return approveAffiliatePayout(context.workspaceId, input.id);
  }),
  markPaid: p.payouts.markPaid.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return markAffiliatePayoutPaid(context.workspaceId, input.id);
  }),
  cancel: p.payouts.cancel.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return cancelAffiliatePayout(context.workspaceId, input.id);
  }),
};
