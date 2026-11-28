import "server-only";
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
} from "@systemcraft/db";
import { marketingEmailProviderSchema } from "@systemcraft/shared";
import {
  NO_CREDENTIAL_MESSAGE,
  type EmailStatsResult,
} from "@/lib/marketing/connectors/types";
import { getEmailConnector } from "@/lib/marketing/connectors/email/registry";
import { assertFeature } from "../../feature-guard";
import { ownerProcedure } from "../../procedures";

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
            subject: campaign.subject,
            html: campaign.html,
            text: campaign.text,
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

export { templates, campaigns };
