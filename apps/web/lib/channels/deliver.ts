import "server-only";
import {
  claimMessageDelivery,
  createMessageDelivery,
  failMessageDelivery,
  getChannelAccount,
  getMessageDelivery,
  outboundMessageContext,
} from "@systemcraft/db";
import { attachmentSchema } from "@systemcraft/shared";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { presignAttachmentDownload } from "@/platform/storage/attachments";
import { decryptChannelCredentials } from "./credentials";
import { sendToChannel } from "./providers";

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
  if (context.author !== "agent" && context.author !== "member") return;
  if (!context.externalId) return;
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
