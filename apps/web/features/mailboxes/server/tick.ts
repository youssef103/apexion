import "server-only";
import { listConnectedMailboxes, type MailboxRecord } from "@systemcraft/db";
import { syncMailbox, type SyncReport } from "./ingest";

const CONCURRENCY = 4;

async function inBatches<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += size) {
    results.push(
      ...(await Promise.all(items.slice(index, index + size).map(work))),
    );
  }
  return results;
}

/**
 * The once-a-minute mailbox pass: reads new mail from every connected
 * mailbox with a chosen folder (push notifications make most of this a
 * no-op) and renews push subscriptions before they lapse.
 */
export async function runMailboxTick(): Promise<{
  synced: number;
  stored: number;
  errors: number;
}> {
  const mailboxes: MailboxRecord[] = (await listConnectedMailboxes()).filter(
    (mailbox) => mailbox.inboundFolderId && mailbox.provider !== "resend",
  );
  const reports: SyncReport[] = await inBatches(
    mailboxes,
    CONCURRENCY,
    (mailbox) => syncMailbox(mailbox),
  );
  return {
    synced: reports.length,
    stored: reports.reduce((sum, report) => sum + report.stored, 0),
    errors: reports.filter((report) => report.error).length,
  };
}
