import "server-only";
import {
  addVisitorMessage,
  createVisitor,
  findChannelVisitor,
  findContactsForChannelAddress,
  getAgentContext,
  getConversationSummary,
  getWorkspaceFeatures,
  hasChannelMessage,
  hasKnowledge,
  isUniqueViolation,
  linkConversationToContact,
  readActiveContactFull,
  setConversationMailbox,
  transitionConversation,
  type StoredAttachment,
} from "@systemcraft/db";
import {
  attachmentMimeSchema,
  dndBlockingField,
  initialConversationState,
  isLocationFeatureEnabled,
  MESSAGE_MAX_LENGTH,
  messagingProviderFeatures,
  notificationKeys,
  type AttachmentMime,
  type Channel,
} from "@systemcraft/shared";
import { after } from "next/server";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { agentTakesOver } from "@/lib/agent/activation";
import { runAgentTurn } from "@/lib/agent/run-turn";
import { notifyWorkspace } from "@/lib/orpc/handlers/notifications";
import { publishSavedChange } from "@/lib/orpc/handlers/realtime";
import {
  attachmentKey,
  storeAttachmentBytes,
} from "@/platform/storage/attachments";
import type { ChannelCredentials } from "@systemcraft/shared";
import {
  downloadChannelAttachment,
  type DownloadedAttachment,
} from "./providers";

const CHANNEL_DETAILS = {
  countryCode: null,
  city: null,
  timezone: null,
  language: null,
  device: "desktop" as const,
  browser: null,
  os: null,
  page: null,
  referrer: null,
};

function normalizeMime(mime: string, name: string): AttachmentMime | null {
  const extension = name.toLowerCase().split(".").at(-1) ?? "";
  const byExtension: Record<string, AttachmentMime> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    pdf: "application/pdf",
  };
  const candidate = attachmentMimeSchema.safeParse(mime);
  if (candidate.success) return candidate.data;
  return byExtension[extension] ?? null;
}

/** Downloads provider media into the dedicated attachment bucket. */
async function storeProviderAttachments(
  workspaceId: string,
  credentials: ChannelCredentials,
  refs: readonly string[],
): Promise<StoredAttachment[]> {
  const stored: StoredAttachment[] = [];
  for (const ref of refs) {
    try {
      const file: DownloadedAttachment = await downloadChannelAttachment({
        credentials,
        ref,
      });
      const mime = normalizeMime(file.mime, file.name);
      if (!mime) continue;
      if (file.bytes.byteLength > 10 * 1024 * 1024) continue;
      const key = attachmentKey(workspaceId, file.name);
      await storeAttachmentBytes(key, file.bytes, mime);
      stored.push({ key, name: file.name, mime, size: file.bytes.byteLength });
    } catch (error) {
      console.error("Could not store channel attachment:", error);
    }
  }
  return stored;
}

/** Stores attachments a mailbox sync already downloaded. */
async function storeDownloadedAttachments(
  workspaceId: string,
  files: readonly DownloadedAttachment[],
): Promise<StoredAttachment[]> {
  const stored: StoredAttachment[] = [];
  for (const file of files) {
    try {
      const mime = normalizeMime(file.mime, file.name);
      if (!mime) continue;
      if (file.bytes.byteLength > 10 * 1024 * 1024) continue;
      const key = attachmentKey(workspaceId, file.name);
      await storeAttachmentBytes(key, file.bytes, mime);
      stored.push({ key, name: file.name, mime, size: file.bytes.byteLength });
    } catch (error) {
      console.error("Could not store mailbox attachment:", error);
    }
  }
  return stored;
}

/**
 * Persists one inbound channel message, then starts the same agent turn the
 * widget uses. Returns false when the workspace has no inbox or widget config.
 */
/** The visitor behind a channel address (an email, a phone), created on first contact. */
export async function findOrCreateChannelVisitor(
  workspaceId: string,
  channel: Channel,
  externalId: string,
) {
  const existing = await findChannelVisitor(workspaceId, channel, externalId);
  if (existing) return existing;
  try {
    return await createVisitor(workspaceId, {
      channel,
      externalId,
      details: CHANNEL_DETAILS,
    });
  } catch (error) {
    // Two identical updates can race past the dedupe check; the loser reuses
    // the visitor the winner created instead of failing the webhook.
    if (
      !isUniqueViolation(error, "visitors_workspace_id_channel_external_id_key")
    ) {
      throw error;
    }
    const winner = await findChannelVisitor(workspaceId, channel, externalId);
    if (!winner) throw error;
    return winner;
  }
}

/**
 * Links a conversation the sender just started to the one active contact
 * with this email (email) or phone (SMS, WhatsApp), so it shows on the
 * contact. Only new conversations: one an owner unlinked stays unlinked when
 * the sender writes again. Nothing is linked when no contact, or more than
 * one, has the address.
 */
async function linkNewConversationToContact(
  workspaceId: string,
  channel: Channel,
  address: string,
  conversationId: string,
): Promise<boolean> {
  const matches = await findContactsForChannelAddress(
    workspaceId,
    channel,
    address,
  );
  if (matches.length !== 1) return false;
  return linkConversationToContact(workspaceId, conversationId, matches[0]!);
}

/** True when the conversation's contact has DND on for its channel. */
async function contactDndBlocks(
  workspaceId: string,
  contactId: string | null | undefined,
  channel: Channel,
): Promise<boolean> {
  if (!contactId) return false;
  const contact = await readActiveContactFull(workspaceId, contactId);
  return contact !== null && dndBlockingField(contact, channel) !== null;
}

export async function handleInboundMessage(input: {
  workspaceId: string;
  channel: Channel;
  externalId: string;
  text: string;
  /** Provider update/message id, used to ignore retried webhooks. */
  providerMessageId?: string;
  /** Downloaded after dedupe, so a retried webhook leaves no orphan objects. */
  credentials?: ChannelCredentials;
  attachmentRefs?: readonly string[];
  /** Files a mailbox sync already downloaded (instead of provider refs). */
  downloadedAttachments?: readonly DownloadedAttachment[];
  /** Email: the mailbox the message arrived at; replies go out from it. */
  mailboxId?: string;
  /** False when the mailbox's agent replies are off: the owner answers. */
  agentAllowed?: boolean;
  /** Email: the subject line, passed on to the Inbound email workflow trigger. */
  subject?: string;
}): Promise<{ conversationId: string; visitorId: string } | null> {
  const { workspaceId, channel, externalId } = input;
  if (
    input.providerMessageId &&
    (await hasChannelMessage(workspaceId, input.providerMessageId))
  ) {
    return null;
  }
  // Safety limit (PRD L-3): keep inbound text within the same bound the
  // widget enforces, so an oversized or malformed payload can't blow up
  // storage or the agent's context window.
  const safeText = input.text.trim().slice(0, MESSAGE_MAX_LENGTH);
  const features = await getWorkspaceFeatures(workspaceId);
  // A switched-off channel still acknowledges its webhook (the caller answers
  // 2xx), so the provider doesn't retry; the message just isn't taken in.
  if (!isLocationFeatureEnabled(features, messagingProviderFeatures[channel]))
    return null;
  const settings = await getAgentContext(workspaceId);
  if (!settings) return null;

  const attachments = input.downloadedAttachments?.length
    ? await storeDownloadedAttachments(workspaceId, input.downloadedAttachments)
    : input.credentials
      ? await storeProviderAttachments(
          workspaceId,
          input.credentials,
          input.attachmentRefs ?? [],
        )
      : [];

  const visitor = await findOrCreateChannelVisitor(
    workspaceId,
    channel,
    externalId,
  );
  const agentAllowed = input.agentAllowed ?? true;
  const agentEnabled =
    agentAllowed &&
    isLocationFeatureEnabled(features, "agent") &&
    agentTakesOver(settings, await hasKnowledge(workspaceId));
  let write;
  try {
    write = await addVisitorMessage(workspaceId, visitor.id, {
      body: safeText || "(empty message)",
      ...(attachments.length ? { attachments } : {}),
      ...(input.providerMessageId
        ? { externalId: input.providerMessageId }
        : {}),
      newConversation: {
        ...initialConversationState(agentEnabled),
        greeting: null,
      },
    });
  } catch (error) {
    // A concurrent duplicate won the unique-id race; its message is saved.
    if (isUniqueViolation(error, "messages_workspace_id_external_id_key")) {
      return null;
    }
    throw error;
  }

  if (input.mailboxId) {
    await setConversationMailbox(
      workspaceId,
      write.conversationId,
      input.mailboxId,
    );
  }

  if (write.changed && write.visitorMessageId) {
    await linkNewConversationToContact(
      workspaceId,
      channel,
      externalId,
      write.conversationId,
    );
  }

  await publishSavedChange({
    workspaceId,
    conversationId: write.conversationId,
    messageIds: write.messageIds,
    stateChanged: write.changed,
  });

  let summary = await getConversationSummary(workspaceId, write.conversationId);
  // Inbound always arrives, but the AI agent doesn't answer a contact with
  // DND on for this channel: a person decides whether to reply.
  const agentMayReply =
    agentAllowed &&
    !(await contactDndBlocks(workspaceId, summary?.crmContactId, channel));
  // Agent replies are off for this mailbox (or blocked by DND) after the
  // conversation started with the agent: hand it to a person instead of
  // leaving it unanswered.
  if (!agentMayReply && summary?.state === "ai") {
    const handoff = await transitionConversation(
      workspaceId,
      write.conversationId,
      {
        fromStates: ["ai"],
        toState: "waiting",
        handoffReason: "agent_off",
        messages: [
          { author: "system", event: { kind: "handoff", reason: "agent_off" } },
        ],
      },
    );
    if (handoff.ok) {
      await publishSavedChange({
        workspaceId,
        conversationId: write.conversationId,
        messageIds: handoff.messageIds,
        stateChanged: true,
      });
      summary = await getConversationSummary(workspaceId, write.conversationId);
    }
  }
  if (summary && (summary.state === "waiting" || summary.state === "human")) {
    await notifyWorkspace(workspaceId, {
      type: "visitor_message",
      ...notificationKeys("visitor_message"),
      params: { conversationId: write.conversationId },
      entityType: "conversation",
      entityId: write.conversationId,
    });
  }

  if (write.visitorMessageId && agentMayReply) {
    after(
      runAgentTurn({
        workspaceId,
        conversationId: write.conversationId,
        visitorMessageId: write.visitorMessageId,
      }),
    );
  }
  if (channel === "email" && write.visitorMessageId) {
    const address = senderAddress(externalId);
    await dispatchWorkflowTriggers({
      workspaceId,
      triggerKind: "inboundEmail",
      contactKey: address,
      contact: { email: address },
      data: {
        from: address,
        subject: input.subject ?? "",
        messageBody: safeText,
        conversationId: write.conversationId,
        visitorMessageId: write.visitorMessageId,
      },
    });
  }
  return { conversationId: write.conversationId, visitorId: visitor.id };
}

/** `Name <a@b.com>` and `a@b.com` both give `a@b.com`, lower-cased. */
function senderAddress(value: string): string {
  const match = value.match(/<([^<>]+)>/);
  return (match?.[1] ?? value).trim().toLowerCase();
}
