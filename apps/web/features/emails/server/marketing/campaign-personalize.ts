import "server-only";
import {
  findContactsForChannelAddress,
  getWorkspaceFeatures,
  listCustomFields,
  listCustomValues,
  readActiveContactFull,
} from "@systemcraft/db";
import {
  resolveMergeTokens,
  resolveMergeTokensInHtml,
  type MergeCustomField,
  type MergeCustomValue,
} from "@systemcraft/shared";

type Content = { subject: string; html: string; text: string };
type Workspace = {
  customFields: readonly MergeCustomField[];
  customValues: readonly MergeCustomValue[];
  contacts: boolean;
};

// A campaign sends hundreds of emails a tick; the workspace's fields and
// values are read once per half minute, not once per recipient.
const CACHE_MS = 30_000;
const MAX_CACHED = 200;
const cache = new Map<string, { at: number; value: Promise<Workspace> }>();

function workspaceMerge(workspaceId: string): Promise<Workspace> {
  const hit = cache.get(workspaceId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = Promise.all([
    listCustomFields(workspaceId),
    listCustomValues(workspaceId),
    getWorkspaceFeatures(workspaceId),
  ]).then(([customFields, customValues, features]) => ({
    customFields,
    customValues,
    contacts: features.contacts,
  }));
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(workspaceId, { at: Date.now(), value });
  value.catch(() => cache.delete(workspaceId));
  return value;
}

/**
 * One recipient's copy of a campaign: every merge field filled from their own
 * contact record (found by id, or by email address for older queued sends), the
 * workspace's custom values and fallbacks. A recipient with no contact gets the
 * fallbacks. Content without tokens is returned as it is.
 */
export async function personalizeCampaignContent(
  workspaceId: string,
  recipient: { contactId: string | null; email: string },
  content: Content,
): Promise<Content> {
  if (
    ![content.subject, content.html, content.text].some((v) => v.includes("{{"))
  ) {
    return content;
  }
  const workspace = await workspaceMerge(workspaceId);
  const contactId =
    recipient.contactId ??
    (
      await findContactsForChannelAddress(workspaceId, "email", recipient.email)
    )[0] ??
    null;
  const contact =
    workspace.contacts && contactId
      ? await readActiveContactFull(workspaceId, contactId)
      : null;
  const options = {
    contact,
    customFields: workspace.customFields,
    customValues: workspace.customValues,
    onMissing: "fallback",
  } as const;
  return {
    subject: resolveMergeTokens(content.subject, {
      ...options,
      singleLine: true,
    }),
    html: resolveMergeTokensInHtml(content.html, options),
    text: resolveMergeTokens(content.text, options),
  };
}
