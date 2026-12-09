import "server-only";
import {
  getMailbox,
  setMailboxStatus,
  updateMailboxCredentials,
  type MailboxRecord,
} from "@systemcraft/db";
import type { MailboxProvider } from "@systemcraft/shared";
import { openMailboxCredentials, sealMailboxCredentials } from "./credentials";
import { googleAdapter } from "./providers/google";
import { imapAdapter, smtpAdapter } from "./providers/imap";
import { outlookAdapter } from "./providers/outlook";
import { resendAdapter } from "./providers/resend";
import { yahooAdapter } from "./providers/yahoo";
import {
  MailboxProviderError,
  type JsonState,
  type MailboxAdapter,
  type ProviderContext,
} from "./providers/types";

const ADAPTERS: Record<MailboxProvider, MailboxAdapter> = {
  outlook: outlookAdapter,
  google: googleAdapter,
  yahoo: yahooAdapter,
  imap: imapAdapter,
  smtp: smtpAdapter,
  resend: resendAdapter,
};

export function adapterFor(provider: MailboxProvider): MailboxAdapter {
  return ADAPTERS[provider];
}

/** Opens a mailbox's credentials for one round of provider calls. */
export function providerContext(
  mailbox: MailboxRecord,
  doFetch: typeof fetch = fetch,
): ProviderContext {
  return {
    mailbox,
    credentials: openMailboxCredentials(mailbox.credentials),
    fetch: doFetch,
    saveCredentials: async (next) => {
      await updateMailboxCredentials(
        mailbox.workspaceId,
        mailbox.id,
        sealMailboxCredentials(next),
      );
    },
    loadSavedCredentials: async () => {
      const saved = await getMailbox(mailbox.workspaceId, mailbox.id);
      return saved?.credentials
        ? openMailboxCredentials(saved.credentials)
        : null;
    },
  };
}

export function syncStateOf(mailbox: MailboxRecord): JsonState | null {
  const value = mailbox.syncState;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state: JsonState = {};
  for (const [key, entry] of Object.entries(value)) {
    if (
      entry === null ||
      typeof entry === "string" ||
      typeof entry === "number" ||
      typeof entry === "boolean"
    ) {
      state[key] = entry;
    }
  }
  return state;
}

/**
 * A rejected login moves the mailbox to "needs reconnect", which the owner
 * sees everywhere the mailbox is used. Other failures leave it connected.
 */
export async function noteProviderFailure(
  mailbox: MailboxRecord,
  error: unknown,
): Promise<void> {
  if (error instanceof MailboxProviderError && error.kind === "auth") {
    await setMailboxStatus(
      mailbox.workspaceId,
      mailbox.id,
      "needs_reconnect",
      error.message.slice(0, 300),
    );
  }
}

export function failureMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}
