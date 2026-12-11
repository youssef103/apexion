import "server-only";
import {
  campaignSendProgress,
  claimCampaignSends,
  enqueueCampaignRecipients,
  failQueuedCampaignSends,
  getEmailCampaign,
  getMailbox,
  listContacts,
  listCustomFields,
  listCustomValues,
  listPendingCampaignQueues,
  mailboxUsage,
  patchEmailCampaignState,
  releaseCampaignSends,
  type MarketingEmailCampaignRecord,
} from "@systemcraft/db";
import { MAILBOX_PER_MINUTE } from "@systemcraft/shared";
import {
  campaignBatchSize,
  getDefaultMailboxSignature,
  htmlToPlainText,
  planCampaign,
  sendClaimedMessage,
} from "@/features/mailboxes/send";
import { campaignHasMergeTokens, resolveCampaignMerge } from "./campaign-merge";
import { personalizeCampaignContent } from "./campaign-personalize";

/** Campaign rows sent through a mailbox carry this instead of a provider id. */
export const MAILBOX_CAMPAIGN_PROVIDER = "mailbox";

type Content = { subject: string; html: string; text: string };

async function campaignContent(
  workspaceId: string,
  campaign: MarketingEmailCampaignRecord,
): Promise<{ ok: true; content: Content } | { ok: false; error: string }> {
  let content = {
    subject: campaign.subject,
    html: campaign.html,
    text: campaign.text,
  };
  if (campaignHasMergeTokens(content)) {
    // Sent one email per contact, so recipient fields are allowed: they are
    // checked here and filled in for each contact when it is sent.
    const [customValues, customFields] = await Promise.all([
      listCustomValues(workspaceId),
      listCustomFields(workspaceId),
    ]);
    const merged = resolveCampaignMerge(content, customValues, {
      recipient: { customFields },
    });
    if (!merged.ok) return { ok: false, error: merged.error };
    content = merged.content;
  }
  return {
    ok: true,
    content: {
      subject: content.subject,
      html: content.html,
      text: content.text?.trim() ? content.text : htmlToPlainText(content.html),
    },
  };
}

export type StartMailboxCampaignResult = {
  campaign: MarketingEmailCampaignRecord;
};

/**
 * Queues one send per chosen contact; the minute schedule sends them in
 * batches that stay inside the mailbox's campaign share of its daily limit.
 */
export async function startMailboxCampaign(
  workspaceId: string,
  campaign: MarketingEmailCampaignRecord,
  input: {
    mailboxId: string;
    contactIds: readonly string[];
    mode: "now" | "schedule";
    scheduledAt?: string | undefined;
  },
): Promise<MarketingEmailCampaignRecord> {
  const fail = async (lastError: string) =>
    (await patchEmailCampaignState(workspaceId, campaign.id, {
      provider: MAILBOX_CAMPAIGN_PROVIDER,
      status: "draft",
      lastError,
    })) ?? campaign;

  const mailbox = await getMailbox(workspaceId, input.mailboxId);
  if (!mailbox) return fail("Choose a mailbox from this workspace.");
  if (mailbox.status !== "connected") {
    return fail("Reconnect this mailbox before sending a campaign from it.");
  }
  const content = await campaignContent(workspaceId, campaign);
  if (!content.ok) return fail(content.error);

  const wanted = new Set(input.contactIds);
  const recipients = (wanted.size > 0 ? await listContacts(workspaceId) : [])
    .filter((contact) => wanted.has(contact.id))
    .map((contact) => contact.emails[0]?.value ?? "")
    .filter((email) => email.length > 0);
  if (recipients.length === 0) {
    return fail("Choose contacts with an email address to send to.");
  }
  const usage = await mailboxUsage(workspaceId, mailbox.id);
  if (planCampaign(recipients.length, mailbox, usage).perDay === 0) {
    return fail(
      "This mailbox's campaign share is 0%. Raise it in Settings → Email to send campaigns.",
    );
  }
  await enqueueCampaignRecipients(workspaceId, {
    mailboxId: mailbox.id,
    campaignId: campaign.id,
    recipients,
  });
  return (
    (await patchEmailCampaignState(workspaceId, campaign.id, {
      provider: MAILBOX_CAMPAIGN_PROVIDER,
      providerCampaignId: mailbox.id,
      status: input.mode === "schedule" ? "scheduled" : "sending",
      scheduledAt:
        input.mode === "schedule" ? (input.scheduledAt ?? null) : null,
      sentAt: null,
      lastError: null,
    })) ?? campaign
  );
}

async function finishIfDone(
  workspaceId: string,
  campaignId: string,
): Promise<void> {
  const progress = await campaignSendProgress(workspaceId, campaignId);
  if (progress.pending > 0) return;
  await patchEmailCampaignState(workspaceId, campaignId, {
    status: progress.sent > 0 ? "sent" : "failed",
    sentAt: new Date().toISOString(),
    lastError:
      progress.failed > 0
        ? `${progress.failed} of ${progress.sent + progress.failed} emails couldn't be sent.`
        : null,
  });
}

/** The minute pass over every mailbox with queued campaign mail. */
export async function processMailboxCampaigns(): Promise<{
  sent: number;
  failed: number;
}> {
  let sent = 0;
  let failed = 0;
  const contentCache = new Map<string, Content>();
  const queues = await listPendingCampaignQueues();
  const byMailbox = new Map<string, typeof queues>();
  for (const queue of queues) {
    byMailbox.set(queue.mailboxId, [
      ...(byMailbox.get(queue.mailboxId) ?? []),
      queue,
    ]);
  }

  for (const [mailboxId, mailboxQueues] of byMailbox) {
    const workspaceId = mailboxQueues[0]!.workspaceId;
    const mailbox = await getMailbox(workspaceId, mailboxId);
    if (!mailbox) continue;
    const ready: string[] = [];
    for (const queue of mailboxQueues) {
      const campaign = await getEmailCampaign(workspaceId, queue.campaignId);
      if (!campaign) continue;
      if (
        campaign.status === "scheduled" &&
        campaign.scheduledAt &&
        Date.parse(campaign.scheduledAt) > Date.now()
      ) {
        continue;
      }
      if (mailbox.status !== "connected") {
        await patchEmailCampaignState(workspaceId, campaign.id, {
          lastError: "Paused: reconnect the mailbox to keep sending.",
        });
        continue;
      }
      if (campaign.status === "scheduled") {
        await patchEmailCampaignState(workspaceId, campaign.id, {
          status: "sending",
        });
      }
      if (!contentCache.has(campaign.id)) {
        const content = await campaignContent(workspaceId, campaign);
        if (!content.ok) {
          // Its merge fields no longer resolve: stop it instead of retrying forever.
          await failQueuedCampaignSends(
            workspaceId,
            { campaignId: campaign.id },
            content.error,
          );
          continue;
        }
        contentCache.set(campaign.id, content.content);
      }
      ready.push(campaign.id);
    }
    if (ready.length === 0) continue;

    // One signature read per batch, before claiming: if it fails, nothing is
    // claimed and the next run tries again.
    let signature: string | null;
    try {
      signature = await getDefaultMailboxSignature(workspaceId);
    } catch {
      continue;
    }
    const usage = await mailboxUsage(workspaceId, mailbox.id);
    const batch = campaignBatchSize(
      mailbox,
      usage,
      MAILBOX_PER_MINUTE[mailbox.provider],
    );
    // Only due campaigns are claimed, so a later one can't block the queue.
    const claimed = await claimCampaignSends(mailbox.id, ready, batch);
    for (let index = 0; index < claimed.length; index += 1) {
      const item = claimed[index]!;
      const content = contentCache.get(item.campaignId);
      if (!content) {
        await releaseCampaignSends(workspaceId, [item.id]);
        continue;
      }
      let personal = content;
      try {
        personal = await personalizeCampaignContent(
          workspaceId,
          { contactId: null, email: item.recipient },
          content,
        );
      } catch (error) {
        console.error("campaign merge fields failed", error);
        // Nothing was sent: it goes back to the queue for the next run.
        await releaseCampaignSends(workspaceId, [item.id]);
        continue;
      }
      const result = await sendClaimedMessage(
        mailbox,
        item.id,
        {
          to: [item.recipient],
          subject: personal.subject,
          text: personal.text,
          html: personal.html,
        },
        { signature },
      );
      if (result.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (result.mailboxDown) {
          // Stop here; the rest go back to the queue for a later run.
          await releaseCampaignSends(
            workspaceId,
            claimed.slice(index + 1).map((rest) => rest.id),
          );
          break;
        }
      }
    }
    for (const campaignId of ready) await finishIfDone(workspaceId, campaignId);
  }
  return { sent, failed };
}
