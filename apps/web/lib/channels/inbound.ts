import "server-only";
import {
  addVisitorMessage,
  createVisitor,
  findChannelVisitor,
  getAgentContext,
  getConversationSummary,
  getWorkspaceFeatures,
  hasChannelMessage,
  hasKnowledge,
  isUniqueViolation,
  type StoredAttachment,
} from "@systemcraft/db";
import {
  attachmentMimeSchema,
  initialConversationState,
  MESSAGE_MAX_LENGTH,
  notificationKeys,
  type AttachmentMime,
  type Channel,
} from "@systemcraft/shared";
import { after } from "next/server";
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

/**
 * Persists one inbound channel message, then starts the same agent turn the
 * widget uses. Returns false when the workspace has no inbox or widget config.
 */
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
  if (!features.inbox) return null;
  const settings = await getAgentContext(workspaceId);
  if (!settings) return null;

  const attachments = input.credentials
    ? await storeProviderAttachments(
        workspaceId,
        input.credentials,
        input.attachmentRefs ?? [],
      )
    : [];

  let visitor = await findChannelVisitor(workspaceId, channel, externalId);
  if (!visitor) {
    try {
      visitor = await createVisitor(workspaceId, {
        channel,
        externalId,
        details: CHANNEL_DETAILS,
      });
    } catch (error) {
      // Two identical updates can race past the dedupe check; the loser reuses
      // the visitor the winner created instead of failing the webhook.
      if (
        !isUniqueViolation(
          error,
          "visitors_workspace_id_channel_external_id_key",
        )
      ) {
        throw error;
      }
      visitor = await findChannelVisitor(workspaceId, channel, externalId);
      if (!visitor) throw error;
    }
  }
  const agentEnabled =
    features.agent && agentTakesOver(settings, await hasKnowledge(workspaceId));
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

  await publishSavedChange({
    workspaceId,
    conversationId: write.conversationId,
    messageIds: write.messageIds,
    stateChanged: write.changed,
  });

  const summary = await getConversationSummary(
    workspaceId,
    write.conversationId,
  );
  if (summary && (summary.state === "waiting" || summary.state === "human")) {
    await notifyWorkspace(workspaceId, {
      type: "visitor_message",
      ...notificationKeys("visitor_message"),
      params: { conversationId: write.conversationId },
      entityType: "conversation",
      entityId: write.conversationId,
    });
  }

  if (write.visitorMessageId) {
    after(
      runAgentTurn({
        workspaceId,
        conversationId: write.conversationId,
        visitorMessageId: write.visitorMessageId,
      }),
    );
  }
  return { conversationId: write.conversationId, visitorId: visitor.id };
}
