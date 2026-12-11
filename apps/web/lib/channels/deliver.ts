import "server-only";
import {
  claimMessageDelivery,
  createMailboxMessageDelivery,
  createMessageDelivery,
  failMessageDelivery,
  getChannelAccount,
  getMessageDelivery,
  getWorkspaceFeatures,
  outboundMessageContext,
} from "@systemcraft/db";
import {
  attachmentSchema,
  isLocationFeatureEnabled,
  messagingProviderFeatures,
} from "@systemcraft/shared";
import { deliverConversationEmail } from "@/features/mailboxes/send";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { presignAttachmentDownload } from "@/platform/storage/attachments";
import { decryptChannelCredentials } from "./credentials";
import { sendToChannel } from "./providers";

const ATTACHMENT_TIMEOUT_MS = 15_000;

function replySubject(subject: string | null): string {
  return subject && !/^re:/i.test(subject)
    ? `Re: ${subject}`
    : (subject ?? "Your conversation with us");
}

async function recordFailure(
  workspaceId: string,
  conversationId: string,
  messageId: string,
  message: string,
): Promise<void> {
  await failMessageDelivery(workspaceId, messageId, message.slice(0, 500));
  await publishWorkspaceEvent(workspaceId, {
    type: "delivery.failed",
    conversationId,
    messageId,
    error: message.slice(0, 300),
  });
}

/** Email replies go out from the conversation's mailbox, with the same delivery row and claim. */
async function deliverThroughMailbox(
  workspaceId: string,
  context: NonNullable<Awaited<ReturnType<typeof outboundMessageContext>>> & {
    mailboxId: string;
    externalId: string;
  },
): Promise<void> {
  const delivery =
    (await createMailboxMessageDelivery(
      workspaceId,
      context.messageId,
      context.mailboxId,
    )) ?? (await getMessageDelivery(workspaceId, context.messageId));
  if (!delivery || delivery.status !== "pending") return;
  if (!(await claimMessageDelivery(workspaceId, context.messageId))) return;

  try {
    const attachments = attachmentSchema
      .array()
      .catch([])
      .parse(context.attachments);
    const files: { filename: string; content: Buffer; contentType: string }[] =
      [];
    for (const attachment of attachments) {
      const response = await fetch(
        await presignAttachmentDownload(attachment.key),
        { signal: AbortSignal.timeout(ATTACHMENT_TIMEOUT_MS) },
      ).catch(() => null);
      if (!response?.ok) continue;
      files.push({
        filename: attachment.name,
        content: Buffer.from(await response.arrayBuffer()),
        contentType: attachment.mime,
      });
    }
    const outcome = await deliverConversationEmail({
      workspaceId,
      messageId: context.messageId,
      mailboxId: context.mailboxId,
      to: context.externalId,
      cc: context.email?.cc ?? [],
      bcc: context.email?.bcc ?? [],
      fromName: context.email?.fromName ?? null,
      html: context.email?.bodyHtml ?? null,
      // A thread the owner started has no email to reply to: its subject
      // goes out as written, without "Re:".
      subject: context.inReplyTo
        ? replySubject(context.subject)
        : (context.subject ?? replySubject(null)),
      text: context.body,
      inReplyTo: context.inReplyTo,
      attachments: files,
      automated: context.author === "agent",
    });
    if (!outcome.ok) throw new Error(outcome.error);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordFailure(
      workspaceId,
      context.conversationId,
      context.messageId,
      message,
    );
  }
}

/**
 * Sends one saved reply back through the channel the visitor used. One delivery
 * row per message and an atomic claim make this safe to call more than once:
 * a retry never double-sends. Failures are durable and shown in the inbox.
 */
async function deliverSavedMessage(
  workspaceId: string,
  messageId: string,
): Promise<void> {
  const context = await outboundMessageContext(workspaceId, messageId);
  if (!context) return;
  if (context.channel === "widget") return;
  const features = await getWorkspaceFeatures(workspaceId);
  if (
    !isLocationFeatureEnabled(
      features,
      messagingProviderFeatures[context.channel],
    )
  )
    return;
  if (context.author !== "agent" && context.author !== "member") return;
  if (!context.externalId) return;
  if (context.channel === "email" && context.mailboxId) {
    await deliverThroughMailbox(workspaceId, {
      ...context,
      mailboxId: context.mailboxId,
      externalId: context.externalId,
    });
    return;
  }
  const account = await getChannelAccount(workspaceId, context.channel);
  if (!account || !account.enabled) return;

  const delivery =
    (await createMessageDelivery(workspaceId, messageId, account.id)) ??
    (await getMessageDelivery(workspaceId, messageId));
  if (!delivery || delivery.status !== "pending") return;
  if (!(await claimMessageDelivery(workspaceId, messageId))) return;

  const attachments = attachmentSchema
    .array()
    .catch([])
    .parse(context.attachments);

  try {
    const signed = await Promise.all(
      attachments.map(async (attachment) => ({
        url: await presignAttachmentDownload(attachment.key),
        mime: attachment.mime,
      })),
    );
    const outcome = await sendToChannel({
      credentials: decryptChannelCredentials(account.credentials),
      to: context.externalId,
      text: context.body,
      attachmentUrls: signed.map((item) => item.url),
      attachmentMimes: signed.map((item) => item.mime),
      attachmentNames: attachments.map((item) => item.name),
      subject:
        context.subject && !/^re:/i.test(context.subject)
          ? `Re: ${context.subject}`
          : (context.subject ?? "Your conversation with us"),
      inReplyTo: context.inReplyTo ?? undefined,
    });
    if (!outcome.ok) throw new Error(outcome.error);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await failMessageDelivery(workspaceId, messageId, message.slice(0, 500));
    await publishWorkspaceEvent(workspaceId, {
      type: "delivery.failed",
      conversationId: context.conversationId,
      messageId,
      error: message.slice(0, 300),
    });
  }
}

/** Called after a save with the ids of the messages that may need delivery. */
export async function deliverSavedMessages(
  workspaceId: string,
  messageIds: readonly string[],
): Promise<void> {
  for (const messageId of messageIds) {
    await deliverSavedMessage(workspaceId, messageId);
  }
}
