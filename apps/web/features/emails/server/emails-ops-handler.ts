import "server-only";
import { ORPCError } from "@orpc/server";
import {
  assertEmailFolder,
  autosaveEmailCampaign,
  autosaveEmailTemplate,
  createEmailFolder,
  createEmailResendCampaign,
  deleteEmailFolder,
  findEmailResendCampaign,
  getEmailCampaign,
  getEmailCampaignSettings,
  getEmailTemplate,
  listConnectorCredentials,
  listEmailFolders,
  listEmailSenderDomains,
  listEmailTemplates,
  listEmailVersions,
  MarketingEmailFolderExistsError,
  MarketingEmailFolderNotFoundError,
  moveEmailItemsToFolder,
  pauseEmailDispatch,
  renameEmailFolder,
  resumeEmailDispatch,
  restoreEmailVersion,
  saveEmailAbTest,
  saveEmailCampaignSchedule,
  saveEmailResendSettings,
  type MarketingEmailCampaignSettingsRecord,
} from "@systemcraft/db";
import {
  emailResendBlocker,
  marketingEmailProviderSchema,
  normalizeSendingDomain,
  type MarketingEmailProvider,
} from "@systemcraft/shared";
import {
  CREDENTIAL_KIND,
  resolveConnectorAuth,
} from "@/lib/marketing/connectors/registry";
import type { ConnectorAuth } from "@/lib/marketing/connectors/types";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { buildDeliverabilityReport } from "./marketing/deliverability";
import {
  activateEmailCampaign,
  emailDispatchView,
  syncCampaignResendTracking,
} from "./marketing/dispatch/activate";
import { mailchimpResendToNonOpeners } from "./marketing/provider-capabilities";

const FLAG = "marketingEmails";

function notFound(message: string): never {
  throw new ORPCError("NOT_FOUND", { message });
}

/** Folder domain errors become typed errors the UI can show. */
async function folderCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof MarketingEmailFolderExistsError) {
      throw new ORPCError("CONFLICT", { message: error.message });
    }
    if (error instanceof MarketingEmailFolderNotFoundError) {
      throw new ORPCError("NOT_FOUND", { message: error.message });
    }
    throw error;
  }
}

async function settingsOf(
  workspaceId: string,
  id: string,
  record?: MarketingEmailCampaignSettingsRecord | null,
) {
  const settings = record ?? (await getEmailCampaignSettings(workspaceId, id));
  const campaign = await getEmailCampaign(workspaceId, id);
  if (!settings || !campaign) notFound("This email campaign doesn't exist.");
  return {
    ...settings,
    resendBlocker: emailResendBlocker(campaign, Date.now()),
  };
}

// ---------------------------------------------------------------------------
// Folders

export const folders = {
  list: ownerProcedure.marketing.emails.folders.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listEmailFolders(context.workspaceId, input.scope);
    },
  ),
  create: ownerProcedure.marketing.emails.folders.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return folderCall(() => createEmailFolder(context.workspaceId, input));
    },
  ),
  rename: ownerProcedure.marketing.emails.folders.rename.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const renamed = await folderCall(() =>
        renameEmailFolder(context.workspaceId, input.id, input.name),
      );
      return renamed ?? notFound("This email folder doesn't exist.");
    },
  ),
  remove: ownerProcedure.marketing.emails.folders.remove.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await deleteEmailFolder(context.workspaceId, input.id))) {
        notFound("This email folder doesn't exist.");
      }
      return { success: true };
    },
  ),
  move: ownerProcedure.marketing.emails.folders.move.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const moved = await folderCall(() =>
        moveEmailItemsToFolder(context.workspaceId, input),
      );
      return { moved };
    },
  ),
};

// ---------------------------------------------------------------------------
// Campaign operations

export const campaignOps = {
  autosave: ownerProcedure.marketing.emails.campaigns.autosave.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...content } = input;
      const result = await autosaveEmailCampaign(context.workspaceId, id, content);
      return result ?? notFound("This email campaign doesn't exist.");
    },
  ),
  listVersions: ownerProcedure.marketing.emails.campaigns.listVersions.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await getEmailCampaign(context.workspaceId, input.id))) {
        notFound("This email campaign doesn't exist.");
      }
      return listEmailVersions(context.workspaceId, {
        kind: "campaign",
        id: input.id,
      });
    },
  ),
  restoreVersion:
    ownerProcedure.marketing.emails.campaigns.restoreVersion.handler(
      async ({ context, input }) => {
        assertFeature(context.workspaceFeatures, FLAG);
        const restored = await restoreEmailVersion(
          context.workspaceId,
          { kind: "campaign", id: input.id },
          input.versionId,
        );
        if (!restored) notFound("This version doesn't exist.");
        return (
          (await getEmailCampaign(context.workspaceId, input.id)) ??
          notFound("This email campaign doesn't exist.")
        );
      },
    ),
  getSettings: ownerProcedure.marketing.emails.campaigns.getSettings.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return settingsOf(context.workspaceId, input.id);
    },
  ),
  saveSchedule: ownerProcedure.marketing.emails.campaigns.saveSchedule.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await getEmailCampaign(context.workspaceId, input.id);
      if (!campaign) notFound("This email campaign doesn't exist.");
      if (campaign.status !== "draft" && campaign.status !== "failed") {
        throw new ORPCError("CONFLICT", {
          message: "Only draft campaigns can change how they are sent.",
        });
      }
      await saveEmailCampaignSchedule(
        context.workspaceId,
        input.id,
        input.schedule,
      );
      return settingsOf(context.workspaceId, input.id);
    },
  ),
  saveAbTest: ownerProcedure.marketing.emails.campaigns.saveAbTest.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await getEmailCampaign(context.workspaceId, input.id);
      if (!campaign) notFound("This email campaign doesn't exist.");
      if (campaign.status !== "draft" && campaign.status !== "failed") {
        throw new ORPCError("CONFLICT", {
          message: "A/B variants can only change while the campaign is a draft.",
        });
      }
      await saveEmailAbTest(context.workspaceId, input.id, {
        settings: input.settings,
        variants: input.variants,
      });
      return settingsOf(context.workspaceId, input.id);
    },
  ),
  saveResend: ownerProcedure.marketing.emails.campaigns.saveResend.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (
        !(await saveEmailResendSettings(
          context.workspaceId,
          input.id,
          input.settings,
        ))
      ) {
        notFound("This email campaign doesn't exist.");
      }
      // A campaign that already went out gets (or loses) its automatic resend now.
      await syncCampaignResendTracking(context.workspaceId, input.id);
      return settingsOf(context.workspaceId, input.id);
    },
  ),
  resendUnopened:
    ownerProcedure.marketing.emails.campaigns.resendUnopened.handler(
      async ({ context, input }) => {
        assertFeature(context.workspaceFeatures, FLAG);
        const campaign = await getEmailCampaign(context.workspaceId, input.id);
        if (!campaign) notFound("This email campaign doesn't exist.");
        const blocker = emailResendBlocker(campaign, Date.now());
        if (blocker) {
          throw new ORPCError("BAD_REQUEST", {
            message: RESEND_BLOCKER_MESSAGES[blocker],
          });
        }
        if (await findEmailResendCampaign(context.workspaceId, campaign.id)) {
          throw new ORPCError("CONFLICT", {
            message: "This campaign was already resent to non-openers.",
          });
        }
        const limit = await checkSharedLimit({
          key: `email-resend:${context.workspaceId}:${campaign.id}`,
          limit: 1,
          windowMs: 60_000,
        });
        if (!limit.allowed) {
          throw new ORPCError("TOO_MANY_REQUESTS", {
            message: "A resend for this campaign is already in progress.",
          });
        }
        const auth = await resolveConnectorAuth(
          context.workspaceId,
          "mailchimp",
          CREDENTIAL_KIND.email,
        );
        if (!auth || !campaign.providerCampaignId) {
          throw new ORPCError("BAD_REQUEST", {
            message: "Connect Mailchimp to resend this campaign.",
          });
        }
        const subject = input.subject?.trim() || null;
        const result = await mailchimpResendToNonOpeners(auth, {
          providerCampaignId: campaign.providerCampaignId,
          subject,
        }).catch((error: unknown) => {
          throw new ORPCError("BAD_GATEWAY", {
            message:
              error instanceof Error
                ? error.message.slice(0, 300)
                : "Mailchimp could not create the resend.",
          });
        });
        return createEmailResendCampaign(context.workspaceId, campaign, {
          subject: subject ?? campaign.subject,
          provider: "mailchimp",
          providerCampaignId: result.providerCampaignId,
          status: result.sent ? "sent" : "failed",
          sentAt: result.sent ? new Date().toISOString() : null,
          lastError: result.error,
        });
      },
    ),
};

async function dispatchOrNotFound(workspaceId: string, id: string) {
  return (
    (await emailDispatchView(workspaceId, id)) ??
    notFound("This campaign hasn't been started with batch, RSS, Smart Send or an A/B test.")
  );
}

/** Starting, pausing and following batch / RSS / Smart Send / A/B sends. */
export const dispatchOps = {
  activate: ownerProcedure.marketing.emails.campaigns.activate.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return activateEmailCampaign(context.workspaceId, input);
    },
  ),
  pause: ownerProcedure.marketing.emails.campaigns.pause.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await pauseEmailDispatch(context.workspaceId, input.id))) {
        throw new ORPCError("CONFLICT", { message: "Only a campaign that is still sending can be paused." });
      }
      return dispatchOrNotFound(context.workspaceId, input.id);
    },
  ),
  resume: ownerProcedure.marketing.emails.campaigns.resume.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await resumeEmailDispatch(context.workspaceId, input.id))) {
        throw new ORPCError("CONFLICT", { message: "This campaign isn't paused." });
      }
      return dispatchOrNotFound(context.workspaceId, input.id);
    },
  ),
  getDispatch: ownerProcedure.marketing.emails.campaigns.getDispatch.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await getEmailCampaign(context.workspaceId, input.id))) {
        notFound("This email campaign doesn't exist.");
      }
      return emailDispatchView(context.workspaceId, input.id);
    },
  ),
};

const RESEND_BLOCKER_MESSAGES = {
  not_sent: "Only a sent campaign can be resent to non-openers.",
  provider_unsupported:
    "Resending to non-openers needs a campaign sent through Mailchimp.",
  no_provider_campaign: "The provider has no record of this campaign.",
  already_resend: "A resend can't be resent again.",
  too_early: "Wait at least 24 hours after sending so opens can come in.",
} as const;

// ---------------------------------------------------------------------------
// Template operations

export const templateOps = {
  list: ownerProcedure.marketing.emails.templates.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listEmailTemplates(context.workspaceId, input);
    },
  ),
  autosave: ownerProcedure.marketing.emails.templates.autosave.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...content } = input;
      const result = await autosaveEmailTemplate(context.workspaceId, id, content);
      return result ?? notFound("This email template doesn't exist.");
    },
  ),
  listVersions: ownerProcedure.marketing.emails.templates.listVersions.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await getEmailTemplate(context.workspaceId, input.id))) {
        notFound("This email template doesn't exist.");
      }
      return listEmailVersions(context.workspaceId, {
        kind: "template",
        id: input.id,
      });
    },
  ),
  restoreVersion:
    ownerProcedure.marketing.emails.templates.restoreVersion.handler(
      async ({ context, input }) => {
        assertFeature(context.workspaceFeatures, FLAG);
        const restored = await restoreEmailVersion(
          context.workspaceId,
          { kind: "template", id: input.id },
          input.versionId,
        );
        if (!restored) notFound("This version doesn't exist.");
        return (
          (await getEmailTemplate(context.workspaceId, input.id)) ??
          notFound("This email template doesn't exist.")
        );
      },
    ),
};

/** Validates a folder id given on campaign/template create or update. */
export async function checkFolder(
  workspaceId: string,
  scope: "campaign" | "template",
  folderId: string | null | undefined,
): Promise<void> {
  await folderCall(() => assertEmailFolder(workspaceId, scope, folderId));
}

// ---------------------------------------------------------------------------
// Deliverability

async function connectedProviders(
  workspaceId: string,
): Promise<{ provider: MarketingEmailProvider; auth: ConnectorAuth }[]> {
  const credentials = await listConnectorCredentials(workspaceId);
  const providers = new Set<MarketingEmailProvider>();
  for (const credential of credentials) {
    if (credential.kind !== CREDENTIAL_KIND.email) continue;
    const parsed = marketingEmailProviderSchema.safeParse(credential.provider);
    if (parsed.success) providers.add(parsed.data);
  }
  const resolved = await Promise.all(
    [...providers].map(async (provider) => ({
      provider,
      auth: await resolveConnectorAuth(workspaceId, provider, CREDENTIAL_KIND.email),
    })),
  );
  return resolved.flatMap((entry) =>
    entry.auth ? [{ provider: entry.provider, auth: entry.auth }] : [],
  );
}

export const deliverability = {
  getReport: ownerProcedure.marketing.emails.deliverability.getReport.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const domain = normalizeSendingDomain(input.domain);
      if (!domain) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Enter a domain like example.com.",
        });
      }
      const limit = await checkSharedLimit({
        key: `email-deliverability:${context.workspaceId}`,
        limit: 20,
        windowMs: 60_000,
      });
      if (!limit.allowed) {
        throw new ORPCError("TOO_MANY_REQUESTS", {
          message: "Too many checks. Try again in a minute.",
        });
      }
      return buildDeliverabilityReport(domain, input.dkimSelectors, {
        providers: await connectedProviders(context.workspaceId),
      });
    },
  ),
  listSenderDomains:
    ownerProcedure.marketing.emails.deliverability.listSenderDomains.handler(
      ({ context }) => {
        assertFeature(context.workspaceFeatures, FLAG);
        return listEmailSenderDomains(context.workspaceId);
      },
    ),
};
