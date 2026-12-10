import "server-only";
import { readMailboxSignatures } from "@systemcraft/db";
import { mailboxSignaturesSchema, type MailboxSignatures } from "@systemcraft/shared";

export async function getMailboxSignatures(workspaceId: string): Promise<MailboxSignatures> {
  const stored = await readMailboxSignatures(workspaceId);
  return stored === null
    ? { revision: 0, defaultId: null, signatures: [] }
    : mailboxSignaturesSchema.parse(stored);
}

export async function getDefaultMailboxSignature(workspaceId: string): Promise<string | null> {
  const { signatures, defaultId } = await getMailboxSignatures(workspaceId);
  return signatures.find(({ id }) => id === defaultId)?.text ?? null;
}
