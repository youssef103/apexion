import "server-only";
import { createHash } from "node:crypto";
import {
  createEmailCampaign,
  createEmailTemplate,
  deleteEmailCampaign,
  deleteEmailTemplate,
  getEmailCampaign,
  getEmailStatistics,
  listEmailCampaigns,
  listEmailTemplates,
  patchEmailCampaignState,
  updateEmailCampaign,
  updateEmailTemplate,
  listContacts,
  listCustomValues,
} from "@systemcraft/db";
import { marketingEmailProviderSchema } from "@systemcraft/shared";
import {
  NO_CREDENTIAL_MESSAGE,
  type EmailStatsResult,
} from "@/lib/marketing/connectors/types";
import { getEmailConnector } from "./connectors/email/registry";
import {
  campaignHasMergeTokens,
  resolveCampaignMerge,
} from "./marketing/campaign-merge";
import { loadWorkspaceMergeContext } from "./marketing/merge-context";
import { sendTestEmail } from "./marketing/test-send";
import {
  MAILBOX_CAMPAIGN_PROVIDER,
  startMailboxCampaign,
} from "./marketing/mailbox-campaigns";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "marketingEmails";

function readableError(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : "The provider request failed.";
}

function toStoredStats(stats: EmailStatsResult) {
  return {
    sent: stats.sent,
    ...(stats.delivered !== undefined ? { delivered: stats.delivered } : {}),
    opens: stats.opens,
    clicks: stats.clicks,
    ...(stats.bounces !== undefined ? { bounces: stats.bounces } : {}),
    ...(stats.unsubscribes !== undefined
      ? { unsubscribes: stats.unsubscribes }
      : {}),
    ...(stats.series ? { series: stats.series } : {}),
  };
}

async function patchState(
  workspaceId: string,
  id: string,
  patch: Parameters<typeof patchEmailCampaignState>[2],
) {
  const updated = await patchEmailCampaignState(workspaceId, id, patch);
  if (!updated) throw new Error("This email campaign doesn't exist.");
  return updated;
}

const templates = {
  list: ownerProcedure.marketing.emails.templates.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listEmailTemplates(context.workspaceId, input);
    },
  ),
  create: ownerProcedure.marketing.emails.templates.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createEmailTemplate(context.workspaceId, input);
    },
  ),
  update: ownerProcedure.marketing.emails.templates.update.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...patch } = input;
      const updated = await updateEmailTemplate(context.workspaceId, id, patch);
      if (!updated) throw new Error("This email template doesn't exist.");
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.emails.templates.remove.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!deleteEmailTemplate(context.workspaceId, input.id)) {
        throw new Error("This email template doesn't exist.");
      }
      return { success: true };
    },
  ),
};

const campaigns = {
  list: ownerProcedure.marketing.emails.campaigns.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listEmailCampaigns(context.workspaceId, input);
    },
  ),
  create: ownerProcedure.marketing.emails.campaigns.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createEmailCampaign(context.workspaceId, input);
    },
  ),
  update: ownerProcedure.marketing.emails.campaigns.update.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...patch } = input;
      const updated = await updateEmailCampaign(context.workspaceId, id, patch);
      if (!updated) throw new Error("This email campaign doesn't exist.");
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.emails.campaigns.remove.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!deleteEmailCampaign(context.workspaceId, input.id)) {
        throw new Error("This email campaign doesn't exist.");
      }
      return { success: true };
    },
  ),
  send: ownerProcedure.marketing.emails.campaigns.send.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await getEmailCampaign(context.workspaceId, input.id);
      if (!campaign) throw new Error("This email campaign doesn't exist.");

      if (input.mailboxId) {
        return startMailboxCampaign(context.workspaceId, campaign, {
          mailboxId: input.mailboxId,
          contactIds: input.audience.contactIds,
          mode: input.mode,
          scheduledAt: input.scheduledAt,
        });
      }

      const connector = await getEmailConnector(
        context.workspaceId,
        input.provider,
      );
      if (connector.simulated) {
        return patchState(context.workspaceId, input.id, {
          provider: input.provider,
          status: "draft",
          lastError: NO_CREDENTIAL_MESSAGE,
        });
      }

      // Merge fields: only workspace-wide values can be filled in a provider
      // campaign; recipient-dependent tokens are refused (see campaign-merge).
      let content = {
        subject: campaign.subject,
        html: campaign.html,
        text: campaign.text,
      };
      if (campaignHasMergeTokens(content)) {
        const merged = resolveCampaignMerge(
          content,
          await listCustomValues(context.workspaceId),
        );
        if (!merged.ok) {
          return patchState(context.workspaceId, input.id, {
            provider: input.provider,
            status: "draft",
            lastError: merged.error,
          });
        }
        content = merged.content;
      }

      const wanted = new Set(input.audience.contactIds);
      const contacts =
        wanted.size > 0 ? await listContacts(context.workspaceId) : [];
      const recipients = contacts
        .filter((contact) => wanted.has(contact.id))
        .map((contact) => ({
          id: contact.id,
          email: contact.emails[0]?.value ?? null,
        }))
        .filter(
          (entry): entry is { id: string; email: string } =>
            typeof entry.email === "string" && entry.email.length > 0,
        );
      const listId = input.audience.listOrSegmentId;
      if (recipients.length === 0 && !listId) {
        return patchState(context.workspaceId, input.id, {
          provider: input.provider,
          status: "draft",
          lastError:
            "Choose contacts with an email address or a list to send to.",
        });
      }

      try {
        for (const recipient of recipients) {
          await connector.upsertContact({
            email: recipient.email,
            userId: recipient.id,
            subscribed: true,
          });
        }
        let providerCampaignId = campaign.providerCampaignId;
        if (!providerCampaignId) {
          const created = await connector.createCampaign({
            name: campaign.name,
            subject: content.subject,
            html: content.html,
            text: content.text,
            senderName: campaign.senderName,
            senderEmail: campaign.senderEmail,
            listId,
          });
          if (!created.providerCampaignId) {
            throw new Error("The email provider did not return a campaign id.");
          }
          providerCampaignId = created.providerCampaignId;
        }
        await connector.sendCampaign({
          providerCampaignId,
          mode: input.mode,
          scheduledAt: input.scheduledAt,
          listId,
          contactIds: recipients.map((recipient) => recipient.id),
        });
        return patchState(context.workspaceId, input.id, {
          provider: input.provider,
          providerCampaignId,
          status: input.mode === "schedule" ? "scheduled" : "sent",
          scheduledAt:
            input.mode === "schedule" ? (input.scheduledAt ?? null) : null,
          sentAt: input.mode === "now" ? new Date().toISOString() : null,
          lastError: null,
        });
      } catch (error) {
        return patchState(context.workspaceId, input.id, {
          provider: input.provider,
          status: "failed",
          lastError: readableError(error),
        });
      }
    },
  ),
  refreshStats: ownerProcedure.marketing.emails.campaigns.refreshStats.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await getEmailCampaign(context.workspaceId, input.id);
      if (!campaign) throw new Error("This email campaign doesn't exist.");
      // Mailbox campaigns have no provider statistics; progress comes from the queue.
      if (campaign.provider === MAILBOX_CAMPAIGN_PROVIDER) return campaign;
      const parsed = marketingEmailProviderSchema.safeParse(campaign.provider);
      if (!parsed.success || !campaign.providerCampaignId) {
        return patchState(context.workspaceId, input.id, {
          lastError: NO_CREDENTIAL_MESSAGE,
        });
      }
      const connector = await getEmailConnector(
        context.workspaceId,
        parsed.data,
      );
      if (connector.simulated) {
        return patchState(context.workspaceId, input.id, {
          lastError: NO_CREDENTIAL_MESSAGE,
        });
      }
      try {
        const stats = await connector.getStats({
          providerCampaignId: campaign.providerCampaignId,
        });
        return patchState(context.workspaceId, input.id, {
          stats: toStoredStats(stats),
          lastError: null,
        });
      } catch (error) {
        return patchState(context.workspaceId, input.id, {
          lastError: readableError(error),
        });
      }
    },
  ),
};

export const statistics = ownerProcedure.marketing.emails.statistics.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return getEmailStatistics(context.workspaceId, input.range);
  },
);

/**
 * Same gate as `campaigns.send`: the marketingEmails feature plus the
 * settings.manage write capability applied to every mutating marketing
 * procedure in the router (`sendTest` is classified as a write).
 */
export const sendTest = ownerProcedure.marketing.emails.sendTest.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return sendTestEmail(
      {
        workspaceId: context.workspaceId,
        accountEmail: context.user.email,
        checkLimit: checkSharedLimit,
        hashKey: (value) =>
          createHash("sha256").update(value).digest("hex").slice(0, 32),
        getConnector: (provider) =>
          getEmailConnector(context.workspaceId, provider),
        loadMergeContext: (sampleContactId) =>
          loadWorkspaceMergeContext({
            workspaceId: context.workspaceId,
            features: context.workspaceFeatures,
            sampleContactId,
          }),
      },
      input,
    );
  },
);

export { templates, campaigns };
