import "server-only";
import { findMailboxByAddress, saveMailboxConnection } from "@systemcraft/db";
import { MAILBOX_DEFAULT_DAILY_LIMIT } from "@systemcraft/shared";
import { after } from "next/server";
import { sealMailboxCredentials } from "./credentials";
import { syncMailbox } from "./ingest";
import { newWebhookToken } from "./mailboxes-handler";
import { exchangeMailboxCode, type MailboxOAuthTransaction } from "./oauth";
import { googleAddress } from "./providers/google";
import { outlookAddress } from "./providers/outlook";
import { MailboxProviderError, type ProviderContext } from "./providers/types";
import { listImapFolders } from "./providers/imap";
import { withYahooLogin, YAHOO_IMAP, yahooAddress } from "./providers/yahoo";

/**
 * Yahoo grants no scope list to check, and mail-w only works once Yahoo has
 * approved the app, so a real IMAP login proves access before anything is
 * saved.
 */
async function connectYahoo(
  probe: ProviderContext,
): Promise<{ address: string; name: string | null }> {
  const address = await yahooAddress(probe);
  try {
    await withYahooLogin(probe, address, (login) =>
      listImapFolders(YAHOO_IMAP, login),
    );
  } catch (error) {
    if (error instanceof MailboxProviderError && error.kind === "auth")
      throw new Error(
        "Yahoo signed in but refused mail access. The Yahoo app needs approved Mail (mail-w) access.",
      );
    throw error;
  }
  return { address, name: null };
}

/**
 * Finishes an Outlook, Gmail or Yahoo sign-in: exchanges the code, reads
 * which address was granted and saves the mailbox. Reconnecting an address
 * keeps its folder, agent and budget settings.
 */
export async function completeMailboxOAuth(
  transaction: MailboxOAuthTransaction,
  code: string,
): Promise<void> {
  const tokens = await exchangeMailboxCode(code, transaction);
  const credentials = { provider: transaction.provider, ...tokens };
  // A throwaway context: the account isn't saved until its address is known.
  const probe: ProviderContext = {
    mailbox: {
      id: "00000000-0000-0000-0000-000000000000",
      workspaceId: transaction.workspaceId,
      provider: transaction.provider,
      address: "",
      displayName: null,
      credentials: null,
      status: "connected",
      statusDetail: null,
      isDefault: false,
      inboundFolderId: null,
      inboundFolderName: null,
      agentAutoReply: false,
      dailySendLimit: 0,
      campaignSharePercent: 0,
      syncState: null,
      webhookToken: "",
      lastSyncedAt: null,
      connectedAt: new Date().toISOString(),
    },
    credentials,
    saveCredentials: async () => undefined,
    fetch,
  };
  const account =
    transaction.provider === "google"
      ? { address: await googleAddress(probe), name: null }
      : transaction.provider === "yahoo"
        ? await connectYahoo(probe)
        : await outlookAddress(probe);
  const existing = await findMailboxByAddress(
    transaction.workspaceId,
    account.address,
  );
  const record = await saveMailboxConnection(transaction.workspaceId, {
    provider: transaction.provider,
    address: account.address,
    displayName: existing?.displayName ?? account.name,
    // The probe may have refreshed the token (Yahoo rotates refresh tokens).
    credentials: sealMailboxCredentials(probe.credentials),
    dailySendLimit:
      existing?.provider === transaction.provider
        ? existing.dailySendLimit
        : MAILBOX_DEFAULT_DAILY_LIMIT[transaction.provider],
    webhookToken: newWebhookToken(),
  });
  after(syncMailbox(record));
}
