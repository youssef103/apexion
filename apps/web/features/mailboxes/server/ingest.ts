import "server-only";
import {
  saveMailboxSyncState,
  setConversationThread,
  type MailboxRecord,
} from "@systemcraft/db";
import { handleInboundMessage } from "@/lib/channels/inbound";
import { inboxMessageKey, isAutomatedEmail } from "./mime";
import type { FetchedEmail } from "./providers/types";
import {
  adapterFor,
  failureMessage,
  noteProviderFailure,
  providerContext,
  syncStateOf,
} from "./runtime";

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type IngestOutcome = "stored" | "skipped" | "duplicate";

/**
 * Turns one fetched email into an Inbox message on the mailbox's conversation
 * with that sender. Automated mail (bounces, auto-replies, newsletters, our
 * own sends) is dropped so nothing can loop.
 */
export async function ingestFetchedEmail(
  mailbox: MailboxRecord,
  email: FetchedEmail,
): Promise<IngestOutcome> {
  if (mailbox.status !== "connected") return "skipped";
  if (!EMAIL_PATTERN.test(email.from)) return "skipped";
  if (isAutomatedEmail(email, mailbox.address)) return "skipped";
  const written = await handleInboundMessage({
    workspaceId: mailbox.workspaceId,
    channel: "email",
    externalId: email.from,
    providerMessageId: inboxMessageKey(email),
    text: email.text,
    downloadedAttachments: email.attachments,
    mailboxId: mailbox.id,
    agentAllowed: mailbox.agentAutoReply,
    subject: email.subject,
  });
  if (!written) return "duplicate";
  await setConversationThread(
    mailbox.workspaceId,
    written.conversationId,
    email.subject || "Your conversation with us",
    email.messageId ?? `<${email.providerMessageId}@mailbox.invalid>`,
  );
  return "stored";
}

export type SyncReport = {
  mailboxId: string;
  stored: number;
  skipped: number;
  error?: string;
};

/**
 * Pulls new mail from the mailbox's folder and keeps its push subscription
 * alive. The cursor is saved only after the messages are stored, so a crash
 * re-reads them and the message dedupe makes that harmless.
 */
export async function syncMailbox(
  mailbox: MailboxRecord,
  options: { renewPush: boolean } = { renewPush: true },
): Promise<SyncReport> {
  const report: SyncReport = { mailboxId: mailbox.id, stored: 0, skipped: 0 };
  if (mailbox.status !== "connected" || !mailbox.inboundFolderId) return report;
  const adapter = adapterFor(mailbox.provider);
  try {
    const context = providerContext(mailbox);
    let state = syncStateOf(mailbox);
    const result = await adapter.sync(context, state);
    for (const email of result.messages) {
      const outcome = await ingestFetchedEmail(mailbox, email);
      if (outcome === "stored") report.stored += 1;
      else report.skipped += 1;
    }
    state = result.syncState;
    if (options.renewPush && adapter.ensurePush) {
      try {
        state = (await adapter.ensurePush(context, state)) ?? state;
      } catch (error) {
        // Push is an optimisation: the minute sync still delivers mail.
        console.error("Mailbox push renewal failed:", failureMessage(error));
      }
    }
    await saveMailboxSyncState(mailbox.workspaceId, mailbox.id, state);
  } catch (error) {
    report.error = failureMessage(error);
    await noteProviderFailure(mailbox, error);
  }
  return report;
}
