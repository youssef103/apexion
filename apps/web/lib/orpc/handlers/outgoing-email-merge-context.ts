import "server-only";
import {
  getConversationSummary,
  getWorkspaceFeatures,
  listCustomFields,
  listCustomValues,
  readActiveContactFull,
} from "@systemcraft/db";
import { channelSchema, type MergeContext } from "@systemcraft/shared";

/**
 * Merge data for one send: workspace custom values, plus the contact's own
 * fields when the contacts area is on. Everything is read by workspace id from
 * the session, never from the request.
 */
export async function loadOutgoingMergeContext(
  workspaceId: string,
  contactId: string | null,
): Promise<MergeContext> {
  const [features, customValues] = await Promise.all([
    getWorkspaceFeatures(workspaceId),
    listCustomValues(workspaceId),
  ]);
  if (!features.contacts) return { customValues };
  const [customFields, contact] = await Promise.all([
    listCustomFields(workspaceId),
    contactId
      ? readActiveContactFull(workspaceId, contactId)
      : Promise.resolve(null),
  ]);
  return { contact, customFields, customValues };
}

/**
 * The merge context and the address a reply goes to, or `null` when the
 * conversation is not an email thread: other channels send exactly what was
 * typed.
 */
export async function loadReplyMergeContext(
  workspaceId: string,
  conversationId: string,
): Promise<{ merge: MergeContext; to: string } | null> {
  const summary = await getConversationSummary(workspaceId, conversationId);
  if (!summary) return null;
  const channel = channelSchema.catch("widget").parse(summary.visitor.channel);
  if (channel !== "email") return null;
  return {
    merge: await loadOutgoingMergeContext(
      workspaceId,
      summary.crmContactId ?? null,
    ),
    to: summary.visitor.externalId?.trim().toLowerCase() ?? "",
  };
}
