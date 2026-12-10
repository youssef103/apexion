/**
 * Pure attribution rule: which affiliate keeps an order that two claim.
 * "first" keeps the existing credit; "last" moves it to the claimant whose
 * latest referral is strictly newer, but only while the credit is still
 * pending (an approved commission is already in the ledger).
 */
export function resolveOrderClaim(input: {
  attribution: "first" | "last";
  existingState: "pending" | "approved" | "reversed";
  existingReferralAt: number | null;
  claimantReferralAt: number | null;
}): "keep_existing" | "replace" {
  if (input.attribution === "first") return "keep_existing";
  if (input.existingState !== "pending") return "keep_existing";
  if (input.claimantReferralAt === null) return "keep_existing";
  if (
    input.existingReferralAt !== null &&
    input.claimantReferralAt <= input.existingReferralAt
  ) {
    return "keep_existing";
  }
  return "replace";
}

/**
 * Which campaign a click is credited to. The link (or the visitor's existing
 * cookie) names the campaign by its code, which is the campaign id; it counts
 * only when the affiliate is enrolled in it and it is live. Without a usable
 * code the click is tied to a campaign only when exactly one is live for the
 * affiliate; otherwise it stays unattributed (null) rather than guessing.
 * The cookie window follows the matched campaign, or the longest live one.
 */
export function pickClickCampaign(
  live: readonly { id: string; cookieDays: number }[],
  campaignCode: string | null | undefined,
): { campaignId: string | null; cookieDays: number } {
  const code = campaignCode?.trim().toLowerCase() || null;
  const matched =
    (code ? live.find((campaign) => campaign.id.toLowerCase() === code) : undefined) ??
    (live.length === 1 ? live[0] : undefined);
  if (matched) {
    return { campaignId: matched.id, cookieDays: Math.max(1, matched.cookieDays) };
  }
  return {
    campaignId: null,
    cookieDays: Math.max(1, ...live.map((campaign) => campaign.cookieDays)),
  };
}
