import "server-only";
import {
  listContacts,
  listCustomFields,
  listCustomValues,
  type WorkspaceFeaturesRecord,
} from "@systemcraft/db";
import {
  buildSampleContact,
  extractMergeTokens,
  type MergeContext,
} from "@systemcraft/shared";

/**
 * Server-side merge data for one workspace: its custom values (always), plus
 * custom fields and a sample contact when the contacts area is on. A sample id
 * that is not in this workspace falls back to the generic sample contact, so
 * an id can never be used to read another workspace's contact.
 */
export async function loadWorkspaceMergeContext(input: {
  workspaceId: string;
  features: WorkspaceFeaturesRecord;
  sampleContactId?: string;
}): Promise<MergeContext> {
  const customValues = await listCustomValues(input.workspaceId);
  if (!input.features.contacts) {
    return { contact: buildSampleContact(), customValues };
  }
  const [customFields, contacts] = await Promise.all([
    listCustomFields(input.workspaceId),
    input.sampleContactId
      ? listContacts(input.workspaceId)
      : Promise.resolve([]),
  ]);
  const contact = contacts.find((entry) => entry.id === input.sampleContactId);
  return {
    contact: contact ?? buildSampleContact(customFields),
    customFields,
    customValues,
  };
}

/** Tokens that need a contact's own data (everything but workspace custom values). */
export function contactScopedTokens(...texts: (string | null | undefined)[]) {
  return extractMergeTokens(texts.filter(Boolean).join("\n")).filter(
    (id) => !id.startsWith("custom_values."),
  );
}
