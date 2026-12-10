import "server-only";
import { randomBytes } from "node:crypto";
import {
  campaignSendProgress,
  deleteChannelAccount,
  disconnectMailbox,
  getChannelAccount,
  getEmailCampaign,
  failQueuedCampaignSends,
  getMailbox,
  listMailboxes,
  mailboxUsage,
  mailboxUsageByWorkspace,
  removeDisconnectedMailbox,
  saveMailboxSignatures,
  saveMailboxConnection,
  setDefaultMailbox,
  updateMailbox,
  type MailboxRecord,
  type MailboxUsage,
} from "@systemcraft/db";
import {
  MAILBOX_DEFAULT_DAILY_LIMIT,
  MAILBOX_MAX_DAILY_LIMIT,
  mailboxCanReceive,
  MailboxConnectionFailedError,
  MailboxNotFoundError,
  MailboxSignaturesConflictError,
  MailboxUnavailableError,
  type Mailbox,
  type MailboxCredentials,
} from "@systemcraft/shared";
import { after } from "next/server";
import { assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { planCampaign } from "./budget";
import { sealMailboxCredentials } from "./credentials";
import { syncMailbox } from "./ingest";
import { MailboxConnectError } from "./mail-host";
import { mailboxOAuthConfigured, revokeMailboxGrant } from "./oauth";
import { verifyImap, verifySmtp } from "./providers/imap";
import { adapterFor, providerContext, syncStateOf } from "./runtime";
import { getMailboxSignatures } from "./signature-settings";

export const getSignatures = ownerProcedure.mailboxes.getSignatures.handler(
  ({ context }) => getMailboxSignatures(context.workspaceId),
);

export const saveSignatures = ownerProcedure.mailboxes.saveSignatures.handler(
  async ({ context, input }) => {
    const saved = { ...input, revision: input.revision + 1 };
    if (!(await saveMailboxSignatures(context.workspaceId, input.revision, saved))) {
      throw new MailboxSignaturesConflictError();
    }
    return saved;
  },
);

/** Resend has no folders: everything its webhook delivers goes to the Inbox. */
export const RESEND_INBOUND_FOLDER = {
  id: "resend-inbound",
  name: "Resend inbound",
} as const;

function appOrigin(): string | null {
  const value = process.env["NEXT_PUBLIC_APP_URL"];
  return value ? value.replace(/\/+$/, "") : null;
}

export function newWebhookToken(): string {
  return randomBytes(24).toString("hex");
}

export function toMailbox(
  record: MailboxRecord,
  usage: MailboxUsage = { total: 0, campaign: 0 },
): Mailbox {
  const origin = appOrigin();
  return {
    id: record.id,
    provider: record.provider,
    address: record.address,
    displayName: record.displayName,
    status: record.status,
    statusDetail: record.statusDetail,
    isDefault: record.isDefault,
    canReceive: mailboxCanReceive(record.provider),
    inboundFolderId: record.inboundFolderId,
    inboundFolderName: record.inboundFolderName,
    agentAutoReply: record.agentAutoReply,
    dailySendLimit: record.dailySendLimit,
    maxDailySendLimit: MAILBOX_MAX_DAILY_LIMIT[record.provider],
    campaignSharePercent: record.campaignSharePercent,
    sentLast24h: usage.total,
    campaignSentLast24h: usage.campaign,
    webhookUrl:
      record.provider === "resend" && origin
        ? `${origin}/webhooks/email`
        : null,
    lastSyncedAt: record.lastSyncedAt,
    connectedAt: record.connectedAt,
  };
}

function connectFailure(error: unknown): never {
  if (error instanceof MailboxConnectError) {
    throw new MailboxConnectionFailedError({
      message: error.message,
      data: { reason: error.reason },
    });
  }
  throw error;
}

async function requireMailbox(
  workspaceId: string,
  mailboxId: string,
): Promise<MailboxRecord> {
  const mailbox = await getMailbox(workspaceId, mailboxId);
  if (!mailbox) throw new MailboxNotFoundError();
  return mailbox;
}

async function save(
  workspaceId: string,
  credentials: MailboxCredentials,
  input: {
    address: string;
    displayName?: string | undefined;
    inboundFolder?: { id: string; name: string } | null;
    agentAutoReply?: boolean;
  },
): Promise<Mailbox> {
  const record = await saveMailboxConnection(workspaceId, {
    provider: credentials.provider,
    address: input.address,
    displayName: input.displayName?.trim() || null,
    credentials: sealMailboxCredentials(credentials),
    dailySendLimit: MAILBOX_DEFAULT_DAILY_LIMIT[credentials.provider],
    webhookToken: newWebhookToken(),
    inboundFolderId: input.inboundFolder?.id ?? null,
    inboundFolderName: input.inboundFolder?.name ?? null,
    ...(input.agentAutoReply !== undefined
      ? { agentAutoReply: input.agentAutoReply }
      : {}),
  });
  // Records "now" as the starting point, so only new mail is imported.
  after(syncMailbox(record));
  return toMailbox(record);
}

export const list = ownerProcedure.mailboxes.list.handler(
  async ({ context }) => {
    const [records, usage] = await Promise.all([
      listMailboxes(context.workspaceId),
      mailboxUsageByWorkspace(context.workspaceId),
    ]);
    return {
      items: records.map((record) => toMailbox(record, usage.get(record.id))),
      outlookConfigured: mailboxOAuthConfigured("outlook"),
      googleConfigured: mailboxOAuthConfigured("google"),
      yahooConfigured: mailboxOAuthConfigured("yahoo"),
    };
  },
);

export const connectImap = ownerProcedure.mailboxes.connectImap.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "mailboxImap");
    const login = { username: input.username, password: input.password };
    try {
      await verifyImap(input.imap, login);
      await verifySmtp(input.smtp, login);
    } catch (error) {
      connectFailure(error);
    }
    // No folder until the owner picks one: the Inbox reads only that folder.
    return save(
      context.workspaceId,
      {
        provider: "imap",
        imap: input.imap,
        smtp: input.smtp,
        username: input.username,
        password: input.password,
      },
      { address: input.address, displayName: input.displayName },
    );
  },
);

export const connectSmtp = ownerProcedure.mailboxes.connectSmtp.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "mailboxSmtp");
    try {
      await verifySmtp(input.smtp, {
        username: input.username,
        password: input.password,
      });
    } catch (error) {
      connectFailure(error);
    }
    return save(
      context.workspaceId,
      {
        provider: "smtp",
        smtp: input.smtp,
        username: input.username,
        password: input.password,
      },
      { address: input.address, displayName: input.displayName },
    );
  },
);

export const connectResend = ownerProcedure.mailboxes.connectResend.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "mailboxResend");
    return save(
      context.workspaceId,
      {
        provider: "resend",
        apiKey: input.apiKey,
        webhookSecret: input.webhookSecret,
      },
      {
        address: input.address,
        displayName: input.displayName,
        inboundFolder: RESEND_INBOUND_FOLDER,
        // A Resend inbox answered by the agent, as the email channel did.
        agentAutoReply: true,
      },
    );
  },
);

export const folders = ownerProcedure.mailboxes.folders.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    if (mailbox.status !== "connected") throw new MailboxUnavailableError();
    if (mailbox.provider === "resend") return [RESEND_INBOUND_FOLDER];
    try {
      return await adapterFor(mailbox.provider).listFolders(
        providerContext(mailbox),
      );
    } catch (error) {
      throw new MailboxConnectionFailedError({
        message:
          error instanceof Error
            ? error.message.slice(0, 200)
            : "The folders couldn't be read.",
        data: { reason: "provider" },
      });
    }
  },
);

export const update = ownerProcedure.mailboxes.update.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    const folderChanges =
      input.inboundFolder !== undefined &&
      (input.inboundFolder?.id ?? null) !== mailbox.inboundFolderId;
    if (folderChanges && !mailboxCanReceive(mailbox.provider)) {
      throw new MailboxUnavailableError({
        message: "This mailbox only sends; it can't read a folder.",
      });
    }
    const updated = await updateMailbox(context.workspaceId, mailbox.id, {
      ...(input.displayName !== undefined
        ? { displayName: input.displayName?.trim() || null }
        : {}),
      ...(folderChanges
        ? {
            inboundFolderId: input.inboundFolder?.id ?? null,
            inboundFolderName: input.inboundFolder?.name ?? null,
          }
        : {}),
      ...(input.agentAutoReply !== undefined
        ? { agentAutoReply: input.agentAutoReply }
        : {}),
      ...(input.dailySendLimit !== undefined
        ? {
            dailySendLimit: Math.min(
              input.dailySendLimit,
              MAILBOX_MAX_DAILY_LIMIT[mailbox.provider],
            ),
          }
        : {}),
      ...(input.campaignSharePercent !== undefined
        ? { campaignSharePercent: input.campaignSharePercent }
        : {}),
    });
    if (!updated) throw new MailboxNotFoundError();
    if (folderChanges) {
      // The old folder's push subscription is stopped; the next sync starts
      // the new folder from now.
      const adapter = adapterFor(mailbox.provider);
      if (adapter.stopPush && mailbox.status === "connected") {
        after(
          adapter
            .stopPush(providerContext(mailbox), syncStateOf(mailbox))
            .catch(() => undefined),
        );
      }
      after(syncMailbox(updated));
    }
    return toMailbox(
      updated,
      await mailboxUsage(context.workspaceId, updated.id),
    );
  },
);

export const setDefault = ownerProcedure.mailboxes.setDefault.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    if (mailbox.status === "disconnected") throw new MailboxUnavailableError();
    const updated = await setDefaultMailbox(context.workspaceId, mailbox.id);
    if (!updated) throw new MailboxNotFoundError();
    return toMailbox(
      updated,
      await mailboxUsage(context.workspaceId, updated.id),
    );
  },
);

export const disconnect = ownerProcedure.mailboxes.disconnect.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    if (mailbox.status !== "disconnected" && mailbox.credentials) {
      try {
        const providerCtx = providerContext(mailbox);
        const adapter = adapterFor(mailbox.provider);
        await adapter
          .stopPush?.(providerCtx, syncStateOf(mailbox))
          .catch(() => undefined);
        const credentials = providerCtx.credentials;
        if (
          credentials.provider === "google" ||
          credentials.provider === "outlook" ||
          credentials.provider === "yahoo"
        ) {
          await revokeMailboxGrant(
            credentials.provider,
            credentials.refreshToken,
          );
        }
      } catch {
        // Unreadable credentials can't be revoked; forgetting them still works.
      }
    }
    await failQueuedCampaignSends(
      context.workspaceId,
      { mailboxId: mailbox.id },
      "The mailbox was disconnected.",
    );
    // A Resend mailbox carried over from the email channel: retire that
    // channel account too, so its webhook and key stop working.
    if (mailbox.provider === "resend") {
      const legacy = await getChannelAccount(context.workspaceId, "email");
      if (legacy && legacy.identifier.toLowerCase() === mailbox.address) {
        await deleteChannelAccount(context.workspaceId, "email");
      }
    }
    const updated = await disconnectMailbox(context.workspaceId, mailbox.id);
    if (!updated) throw new MailboxNotFoundError();
    return toMailbox(updated);
  },
);

export const remove = ownerProcedure.mailboxes.remove.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    if (!(await removeDisconnectedMailbox(context.workspaceId, mailbox.id))) {
      throw new MailboxUnavailableError();
    }
    return { success: true };
  },
);

export const campaignPlan = ownerProcedure.mailboxes.campaignPlan.handler(
  async ({ context, input }) => {
    const mailbox = await requireMailbox(context.workspaceId, input.mailboxId);
    const usage = await mailboxUsage(context.workspaceId, mailbox.id);
    return {
      mailboxId: mailbox.id,
      ...planCampaign(input.recipients, mailbox, usage),
    };
  },
);

export const campaignProgress =
  ownerProcedure.mailboxes.campaignProgress.handler(
    async ({ context, input }) => {
      const campaign = await getEmailCampaign(
        context.workspaceId,
        input.campaignId,
      );
      const progress = campaign
        ? await campaignSendProgress(context.workspaceId, campaign.id)
        : { pending: 0, sent: 0, failed: 0 };
      return {
        campaignId: input.campaignId,
        mailboxId:
          campaign?.provider === "mailbox" ? campaign.providerCampaignId : null,
        ...progress,
      };
    },
  );
