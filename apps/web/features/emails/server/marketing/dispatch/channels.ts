import "server-only";
import { getMailbox, getWorkspaceFeatures, mailboxUsage } from "@systemcraft/db";
import { isLocationFeatureEnabled, mailboxProviderFeatures, marketingEmailProviderFeatures } from "@systemcraft/shared";
import { planCampaign, sendFromMailbox } from "@/features/mailboxes/send";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "@/lib/marketing/connectors/registry";
import { createBrevoRecipientChannel } from "../provider-capabilities";
import type { ChannelMessage, ChannelSendResult, DispatchRecord, RecipientChannel } from "./types";

/**
 * A workspace mailbox as a recipient channel. Each message is reserved in the
 * mailbox send log under the ledger row's key before it goes out, so it counts
 * against the mailbox's campaign share at once and can never go out twice.
 */
async function mailboxChannel(
  workspaceId: string,
  mailboxId: string,
): Promise<RecipientChannel | { error: string }> {
  const mailbox = await getMailbox(workspaceId, mailboxId);
  if (!mailbox) return { error: "The mailbox this campaign sends from was removed." };
  if (!isLocationFeatureEnabled(await getWorkspaceFeatures(workspaceId), mailboxProviderFeatures[mailbox.provider])) {
    return { error: "This mailbox's email provider is turned off in Features." };
  }
  if (mailbox.status !== "connected") {
    return { error: "Reconnect the mailbox this campaign sends from to keep sending." };
  }
  return {
    channel: "mailbox",
    async remaining() {
      // What the mailbox's campaign share of its rolling daily limit still allows.
      return planCampaign(1, mailbox, await mailboxUsage(workspaceId, mailbox.id)).availableNow;
    },
    async send(message: ChannelMessage): Promise<ChannelSendResult> {
      const outcome = await sendFromMailbox({
        workspaceId,
        mailboxId: mailbox.id,
        purpose: "campaign",
        idempotencyKey: message.idempotencyKey,
        email: {
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        },
      });
      switch (outcome.status) {
        case "sent":
          return { status: "sent", messageId: outcome.messageId };
        case "duplicate":
          return { status: "unknown", error: "A send with this key already exists in the mailbox log." };
        case "over_budget":
          return { status: "deferred", error: "The mailbox reached its campaign share of today's sending limit." };
        case "no_mailbox":
          return { status: "down", error: "The mailbox this campaign sends from was removed." };
        case "unavailable":
          return { status: "down", error: outcome.reason };
        case "failed":
          return { status: "failed", error: outcome.error };
      }
    },
  };
}

/** The channel an activated campaign sends through, or why it can't send now. */
export async function dispatchChannel(
  dispatch: DispatchRecord,
): Promise<RecipientChannel | { error: string }> {
  if (dispatch.channel === "mailbox") {
    if (!dispatch.mailboxId) return { error: "This campaign has no mailbox to send from." };
    return mailboxChannel(dispatch.workspaceId, dispatch.mailboxId);
  }
  if (dispatch.channel === "brevo") {
    if (!isLocationFeatureEnabled(await getWorkspaceFeatures(dispatch.workspaceId), marketingEmailProviderFeatures.brevo)) {
      return { error: "Brevo is turned off in Features." };
    }
    const auth = await resolveConnectorAuth(dispatch.workspaceId, "brevo", CREDENTIAL_KIND.email);
    if (!auth) return { error: "Reconnect Brevo in Settings to keep sending this campaign." };
    return createBrevoRecipientChannel(auth);
  }
  return {
    error:
      "This provider only sends whole-list campaigns, so it can't send per recipient. Send through a mailbox or Brevo.",
  };
}
