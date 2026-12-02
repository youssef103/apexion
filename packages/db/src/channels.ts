import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type ChannelValue =
  "widget" | "telegram" | "whatsapp" | "messenger" | "sms" | "email";
export type DeliveryStatusValue = "pending" | "sent" | "failed";

/** The encrypted JSON produced by `encryptSecret`. Never returned to a client. */
export type StoredCredentials = {
  ciphertext: string;
  iv: string;
  tag: string;
};

export type ChannelAccountRecord = {
  id: string;
  workspaceId: string;
  channel: ChannelValue;
  identifier: string;
  credentials: StoredCredentials;
  enabled: boolean;
  /** Why setup is incomplete after a connect that saved credentials. */
  warning: string | null;
};

const accountFields = [
  "id",
  "workspaceId",
  "channel",
  "identifier",
  "credentials",
  "enabled",
  "warning",
] as const;

type AccountRow = {
  id: string;
  workspaceId: string;
  channel: ChannelValue;
  identifier: string;
  credentials: StoredCredentials;
  enabled: boolean;
  warning: string | null;
};

function toAccount(row: AccountRow): ChannelAccountRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    channel: row.channel,
    identifier: row.identifier,
    credentials: row.credentials,
    enabled: row.enabled,
    warning: row.warning,
  };
}

export async function listChannelAccounts(
  workspaceId: string,
): Promise<ChannelAccountRecord[]> {
  const rows = await getDb()
    .orm.public.ChannelAccount.select(...accountFields)
    .where({ workspaceId })
    .all();
  return rows.map((row) => toAccount(row as AccountRow));
}

/** All accounts for a channel, for Meta's app-wide webhook verify challenge. */
export async function listChannelAccountsByChannel(
  channel: ChannelValue,
): Promise<ChannelAccountRecord[]> {
  const rows = await getDb()
    .orm.public.ChannelAccount.select(...accountFields)
    .where({ channel, enabled: true })
    .all();
  return rows.map((row) => toAccount(row as AccountRow));
}

export async function getChannelAccount(
  workspaceId: string,
  channel: ChannelValue,
): Promise<ChannelAccountRecord | null> {
  const row = await getDb()
    .orm.public.ChannelAccount.select(...accountFields)
    .where({ workspaceId, channel })
    .first();
  return row ? toAccount(row as AccountRow) : null;
}

/**
 * Routes a Meta webhook to the workspace that owns the phone number or Page.
 * Callers must verify the signature with the returned account's app secret
 * before trusting any payload.
 */
export async function findChannelAccountByIdentifier(
  channel: ChannelValue,
  identifier: string,
): Promise<ChannelAccountRecord | null> {
  const row = await getDb()
    .orm.public.ChannelAccount.select(...accountFields)
    .where({ channel, identifier, enabled: true })
    .first();
  return row ? toAccount(row as AccountRow) : null;
}

export async function upsertChannelAccount(
  workspaceId: string,
  channel: ChannelValue,
  identifier: string,
  credentials: StoredCredentials,
): Promise<ChannelAccountRecord> {
  const collision = await getDb()
    .orm.public.ChannelAccount.select("workspaceId")
    .where({ channel, identifier })
    .first();
  if (collision && collision.workspaceId !== workspaceId) {
    throw new Error(
      "This channel account is already connected to another workspace",
    );
  }
  // Reconnecting replaces the old credentials, so an old warning no longer applies.
  const payload = { identifier, credentials, enabled: true, warning: null };
  const existing = await getChannelAccount(workspaceId, channel);
  if (existing) {
    const row = await getDb()
      .orm.public.ChannelAccount.select(...accountFields)
      .where({ workspaceId, channel })
      .update(payload);
    return toAccount(row as AccountRow);
  }
  try {
    const row = await getDb()
      .orm.public.ChannelAccount.select(...accountFields)
      .create({ workspaceId, channel, ...payload });
    return toAccount(row as AccountRow);
  } catch (error) {
    if (!isUniqueViolation(error, "channel_accounts_workspace_id_channel_key"))
      throw error;
    const row = await getDb()
      .orm.public.ChannelAccount.select(...accountFields)
      .where({ workspaceId, channel })
      .update(payload);
    return toAccount(row as AccountRow);
  }
}

/** Records why a saved channel still needs setup, or clears the notice. */
export async function setChannelAccountWarning(
  workspaceId: string,
  channel: ChannelValue,
  warning: string | null,
): Promise<void> {
  await getDb()
    .orm.public.ChannelAccount.select("id")
    .where({ workspaceId, channel })
    .update({ warning });
}

/** Everything needed to send one saved message back through its channel. */
export async function outboundMessageContext(
  workspaceId: string,
  messageId: string,
): Promise<{
  messageId: string;
  conversationId: string;
  author: string;
  body: string;
  attachments: { key: string; name: string; mime: string; size: number }[];
  channel: ChannelValue;
  externalId: string | null;
  subject: string | null;
  inReplyTo: string | null;
} | null> {
  const row = await getDb()
    .orm.public.Message.select(
      "id",
      "conversationId",
      "author",
      "body",
      "attachments",
    )
    .include("conversation", (conversation) =>
      conversation
        .select("visitorId", "channelSubject", "channelMessageId")
        .include("visitor", (visitor) =>
          visitor.select("channel", "externalId"),
        ),
    )
    .where({ workspaceId, id: messageId })
    .first();
  const visitor = row?.conversation?.visitor as
    { channel: ChannelValue; externalId: string | null } | null | undefined;
  const thread = row?.conversation as
    | { channelSubject: string | null; channelMessageId: string | null }
    | null
    | undefined;
  if (!row || !visitor) return null;
  return {
    messageId: row.id,
    conversationId: row.conversationId,
    author: row.author,
    body: row.body,
    attachments: Array.isArray(row.attachments)
      ? (row.attachments as {
          key: string;
          name: string;
          mime: string;
          size: number;
        }[])
      : [],
    channel: visitor.channel,
    externalId: visitor.externalId,
    subject: thread?.channelSubject ?? null,
    inReplyTo: thread?.channelMessageId ?? null,
  };
}

/** Turn an existing account on or off without touching its credentials. */
export async function setChannelAccountEnabled(
  workspaceId: string,
  channel: ChannelValue,
  enabled: boolean,
): Promise<ChannelAccountRecord | null> {
  const row = await getDb()
    .orm.public.ChannelAccount.select(...accountFields)
    .where({ workspaceId, channel })
    .update({ enabled });
  return row ? toAccount(row as AccountRow) : null;
}

/** Stores the email thread context on a conversation for reply threading. */
export async function setConversationThread(
  workspaceId: string,
  conversationId: string,
  subject: string,
  messageId: string,
): Promise<void> {
  await getDb()
    .orm.public.Conversation.select("id")
    .where({ workspaceId, id: conversationId })
    .update({ channelSubject: subject, channelMessageId: messageId });
}

export async function deleteChannelAccount(
  workspaceId: string,
  channel: ChannelValue,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.ChannelAccount.select("id")
    .where({ workspaceId, channel })
    .delete();
  return row !== null;
}

export type DeliveryRecord = {
  id: string;
  workspaceId: string;
  messageId: string;
  channelAccountId: string;
  status: DeliveryStatusValue;
  error: string | null;
  attempts: number;
};

const deliveryFields = [
  "id",
  "workspaceId",
  "messageId",
  "channelAccountId",
  "status",
  "error",
  "attempts",
] as const;

type DeliveryRow = {
  id: string;
  workspaceId: string;
  messageId: string;
  channelAccountId: string;
  status: DeliveryStatusValue;
  error: string | null;
  attempts: number;
};

function toDelivery(row: DeliveryRow): DeliveryRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    messageId: row.messageId,
    channelAccountId: row.channelAccountId,
    status: row.status,
    error: row.error,
    attempts: row.attempts,
  };
}

/** Idempotent: a retried send never creates a second delivery or sends twice. */
export async function createMessageDelivery(
  workspaceId: string,
  messageId: string,
  channelAccountId: string,
): Promise<DeliveryRecord | null> {
  try {
    const row = await getDb()
      .orm.public.MessageDelivery.select(...deliveryFields)
      .create({ workspaceId, messageId, channelAccountId });
    return toDelivery(row as DeliveryRow);
  } catch (error) {
    if (!isUniqueViolation(error, "message_deliveries_message_id_key"))
      throw error;
    return null;
  }
}

export async function getMessageDelivery(
  workspaceId: string,
  messageId: string,
): Promise<DeliveryRecord | null> {
  const row = await getDb()
    .orm.public.MessageDelivery.select(...deliveryFields)
    .where({ workspaceId, messageId })
    .first();
  return row ? toDelivery(row as DeliveryRow) : null;
}

/** Claims one pending delivery so two workers can't send the same message. */
export async function claimMessageDelivery(
  workspaceId: string,
  messageId: string,
): Promise<DeliveryRecord | null> {
  const row = await getDb()
    .orm.public.MessageDelivery.select(...deliveryFields)
    .where({ workspaceId, messageId, status: "pending" })
    .update({ status: "sent" });
  return row ? toDelivery(row as DeliveryRow) : null;
}

export async function failMessageDelivery(
  workspaceId: string,
  messageId: string,
  error: string,
): Promise<DeliveryRecord | null> {
  const row = await getDb()
    .orm.public.MessageDelivery.select(...deliveryFields)
    .where({ workspaceId, messageId })
    .update({ status: "failed", error });
  return row ? toDelivery(row as DeliveryRow) : null;
}
