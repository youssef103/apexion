import "server-only";
import {
  claimDueEmailDispatches,
  claimDueEmailResends,
  claimEmailSends,
  createEmailResendCampaign,
  createEmailRssItemCampaign,
  emailSendCounts,
  findEmailResendCampaign,
  finishEmailSend,
  getEmailCampaign,
  getEmailCampaignSettings,
  insertEmailSends,
  listContacts,
  markEmailResendRunning,
  nextEmailSendDueAt,
  patchEmailCampaignState,
  releaseEmailDispatch,
  releaseEmailHoldout,
  sentEmailRecipients,
  setEmailVariantWinner,
  suppressedEmailContacts,
  sweepStaleEmailResends,
  sweepStaleEmailSends,
  type ClaimedEmailDispatch,
} from "@systemcraft/db";
import { EMAIL_SEND_STALE_MINUTES } from "./engine";
import type { DispatchRecord, DispatchStore, Recipient } from "./types";

function toRecord(row: ClaimedEmailDispatch): DispatchRecord {
  return { ...row, claimToken: row.claimToken };
}

/**
 * Recipients of the chosen contacts: first email address, lower-cased and
 * de-duplicated; contacts that unsubscribed (DND for all or for email) or have
 * no address are left out.
 */
export async function audienceRecipients(
  workspaceId: string,
  contactIds: readonly string[],
): Promise<Recipient[]> {
  const wanted = new Set(contactIds);
  if (wanted.size === 0) return [];
  const seen = new Set<string>();
  const recipients: Recipient[] = [];
  for (const contact of await listContacts(workspaceId)) {
    if (!wanted.has(contact.id) || contact.dnd || contact.dndEmail) continue;
    const email = contact.emails[0]?.value.trim().toLowerCase() ?? "";
    if (!email.includes("@") || seen.has(email)) continue;
    seen.add(email);
    recipients.push({ contactId: contact.id, email });
  }
  return recipients;
}

export const dispatchStore: DispatchStore = {
  async sweep() {
    const sends = await sweepStaleEmailSends(EMAIL_SEND_STALE_MINUTES);
    const resends = await sweepStaleEmailResends();
    return { sends, resends };
  },
  async claimDispatches(limit, leaseSeconds) {
    return (await claimDueEmailDispatches(limit, leaseSeconds)).map(toRecord);
  },
  async claimResends(limit, leaseSeconds) {
    return (await claimDueEmailResends(limit, leaseSeconds)).map(toRecord);
  },
  release(dispatch, patch) {
    return releaseEmailDispatch(dispatch.id, dispatch.claimToken, patch);
  },
  markResendRunning(dispatch) {
    return markEmailResendRunning(dispatch.id, dispatch.claimToken);
  },
  async loadCampaign(workspaceId, campaignId) {
    const [campaign, settings] = await Promise.all([
      getEmailCampaign(workspaceId, campaignId),
      getEmailCampaignSettings(workspaceId, campaignId),
    ]);
    if (!campaign || !settings) return null;
    return {
      campaign: {
        id: campaign.id,
        name: campaign.name,
        subject: campaign.subject,
        html: campaign.html,
        text: campaign.text,
        previewText: campaign.previewText,
        senderName: campaign.senderName,
        senderEmail: campaign.senderEmail,
        status: campaign.status,
        folderId: campaign.folderId,
        provider: campaign.provider,
        providerCampaignId: campaign.providerCampaignId,
        sentAt: campaign.sentAt,
        lastError: campaign.lastError,
      },
      schedule: settings.schedule,
      abTest: settings.abTest,
      resend: settings.resend,
      variants: settings.variants.map((variant) => ({
        label: variant.label,
        subject: variant.subject,
        previewText: variant.previewText,
        html: variant.html,
        text: variant.text,
        weightBp: variant.weightBp,
        winner: variant.winner,
      })),
    };
  },
  async patchCampaign(workspaceId, campaignId, patch) {
    await patchEmailCampaignState(workspaceId, campaignId, patch);
  },
  claimSends(campaignId, input) {
    return claimEmailSends(campaignId, input);
  },
  async finishSend(send, outcome) {
    await finishEmailSend(send.id, send.claimToken, outcome);
  },
  counts(campaignId, round) {
    return emailSendCounts(campaignId, round);
  },
  nextDueAt(campaignId, round) {
    return nextEmailSendDueAt(campaignId, round);
  },
  suppressed(workspaceId, contactIds) {
    return suppressedEmailContacts(workspaceId, contactIds);
  },
  releaseHoldout(campaignId, label) {
    return releaseEmailHoldout(campaignId, label);
  },
  setWinner(workspaceId, campaignId, label, stats) {
    return setEmailVariantWinner(workspaceId, campaignId, label, stats);
  },
  insertSends(workspaceId, campaignId, round, rows) {
    return insertEmailSends(workspaceId, campaignId, round, rows);
  },
  sentRecipients(campaignId, round) {
    return sentEmailRecipients(campaignId, round);
  },
  audienceRecipients,
  createRssChild(workspaceId, input) {
    return createEmailRssItemCampaign(workspaceId, input);
  },
  async hasProviderResend(workspaceId, campaignId) {
    return (await findEmailResendCampaign(workspaceId, campaignId)) !== null;
  },
  async recordProviderResend(workspaceId, campaignId, result) {
    const parent = await getEmailCampaign(workspaceId, campaignId);
    if (!parent || !parent.provider) return;
    await createEmailResendCampaign(workspaceId, parent, {
      subject: result.subject,
      provider: parent.provider,
      providerCampaignId: result.providerCampaignId,
      status: result.sent ? "sent" : "failed",
      sentAt: result.sent ? new Date().toISOString() : null,
      lastError: result.error,
    });
  },
};
