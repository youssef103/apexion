import "server-only";
import {
  deleteChannelAccount,
  getChannelAccount,
  lastInboundAtByChannel,
  listChannelAccounts,
  setChannelAccountEnabled,
  setChannelAccountWarning,
  upsertChannelAccount,
  type ChannelAccountRecord,
  type ChannelValue,
} from "@systemcraft/db";
import type { ChannelAccount } from "@systemcraft/shared";
import {
  ChannelNotConnectedError,
  ChannelRejectedError,
} from "@systemcraft/shared";
import { after } from "next/server";
import { assertChannelFeature, assertFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";
import {
  decryptChannelCredentials,
  encryptChannelCredentials,
} from "@/lib/channels/credentials";
import {
  telegramDeleteWebhook,
  telegramGetMe,
  telegramSetWebhook,
  telegramWebhookSecret,
  verifyMetaIdentifier,
} from "@/lib/channels/providers";
import {
  attachmentKey,
  isAttachmentKey,
  presignAttachmentUpload,
} from "@/platform/storage/attachments";

function appUrl(): string {
  const value = process.env["NEXT_PUBLIC_APP_URL"];
  if (!value) throw new Error("NEXT_PUBLIC_APP_URL is not set");
  return value.replace(/\/+$/, "");
}

function webhookUrl(workspaceId: string, channel: ChannelValue): string {
  const base = appUrl();
  return channel === "telegram"
    ? `${base}/webhooks/telegram/${workspaceId}`
    : `${base}/webhooks/${channel}`;
}

function toAccount(
  workspaceId: string,
  record: ChannelAccountRecord,
  warning: string | null = record.warning,
): ChannelAccount {
  return {
    id: record.id,
    channel: record.channel,
    identifier: record.identifier,
    enabled: record.enabled,
    webhookUrl: webhookUrl(workspaceId, record.channel),
    // Secrets are write-only: they are never returned to the client.
    verifyToken: null,
    warning,
  };
}

export const list = ownerProcedure.channels.list.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    const [accounts, lastInbound] = await Promise.all([
      listChannelAccounts(context.workspaceId),
      lastInboundAtByChannel(context.workspaceId),
    ]);
    return {
      accounts: accounts.map((account) => ({
        ...toAccount(context.workspaceId, account),
        lastMessageAt: lastInbound.get(account.channel) ?? null,
      })),
    };
  },
);

export const connect = ownerProcedure.channels.connect.handler(
  async ({ context, input }) => {
    assertChannelFeature(context.workspaceFeatures, input.channel);
    let credentials = input;
    let identifier: string;

    switch (credentials.channel) {
      case "telegram": {
        const bot = await telegramGetMe(credentials.botToken);
        if (!bot) {
          throw new ChannelRejectedError({
            data: { channel: "telegram", reason: "token" },
          });
        }
        const webhookSecret =
          credentials.webhookSecret ?? telegramWebhookSecret();
        credentials = { ...credentials, webhookSecret };
        identifier = bot.id;
        break;
      }
      case "whatsapp": {
        identifier = credentials.phoneNumberId;
        const owned = await verifyMetaIdentifier({
          identifier,
          accessToken: credentials.accessToken,
        });
        if (!owned) {
          throw new ChannelRejectedError({
            data: { channel: "whatsapp", reason: "ownership" },
          });
        }
        break;
      }
      case "messenger": {
        identifier = credentials.pageId;
        const owned = await verifyMetaIdentifier({
          identifier,
          accessToken: credentials.pageAccessToken,
        });
        if (!owned) {
          throw new ChannelRejectedError({
            data: { channel: "messenger", reason: "ownership" },
          });
        }
        break;
      }
      case "sms":
        identifier = credentials.fromNumber;
        break;
      case "email":
        identifier = credentials.fromEmail.toLowerCase();
        break;
      default: {
        const unhandled: never = credentials;
        throw new Error(`Unsupported channel: ${String(unhandled)}`);
      }
    }

    const record = await upsertChannelAccount(
      context.workspaceId,
      credentials.channel,
      identifier,
      encryptChannelCredentials(credentials),
    );

    let warning: string | null = null;
    if (credentials.channel === "telegram") {
      const url = webhookUrl(context.workspaceId, "telegram");
      if (!url.startsWith("https://")) {
        warning =
          "The bot token was saved, but Telegram needs an HTTPS webhook URL, so it wasn't registered. Use a tunnel for local testing, then reconnect; or register the webhook URL below manually with setWebhook.";
      } else {
        const registered = await telegramSetWebhook(
          credentials.botToken,
          url,
          credentials.webhookSecret ?? "",
        );
        if (!registered.ok) {
          warning = `The bot token was saved, but Telegram rejected the webhook: ${registered.error}`;
        }
      }
    }
    // Saved above; the notice survives a reload because it is part of the row.
    await setChannelAccountWarning(
      context.workspaceId,
      credentials.channel,
      warning,
    );
    return toAccount(context.workspaceId, record, warning);
  },
);

export const setEnabled = ownerProcedure.channels.setEnabled.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    if (input.enabled)
      assertChannelFeature(context.workspaceFeatures, input.channel);
    const record = await setChannelAccountEnabled(
      context.workspaceId,
      input.channel,
      input.enabled,
    );
    if (!record) {
      throw new ChannelNotConnectedError();
    }
    return toAccount(context.workspaceId, record);
  },
);

export const disconnect = ownerProcedure.channels.disconnect.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    const existing = await getChannelAccount(
      context.workspaceId,
      input.channel,
    );
    if (existing?.channel === "telegram") {
      const credentials = decryptChannelCredentials(existing.credentials);
      if (credentials.channel === "telegram") {
        after(telegramDeleteWebhook(credentials.botToken));
      }
    }
    await deleteChannelAccount(context.workspaceId, input.channel);
    return { ok: true };
  },
);

export const createAttachmentUpload =
  ownerProcedure.channels.createAttachmentUpload.handler(
    async ({ context, input }) => {
      const key = attachmentKey(context.workspaceId, input.name);
      if (!isAttachmentKey(context.workspaceId, key)) {
        throw new Error("Invalid attachment key");
      }
      const upload = await presignAttachmentUpload(key, input.mime, input.size);
      return { key, ...upload };
    },
  );
