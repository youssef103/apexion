import "server-only";
import type { MailServerEndpoint } from "@systemcraft/shared";
import * as z from "zod";
import { YAHOO_USERINFO } from "../oauth";
import {
  listImapFolders,
  sendWithSentCopy,
  syncImapFolder,
  type MailLogin,
} from "./imap";
import { oauthAccessToken } from "./oauth-token";
import {
  failFromResponse,
  MailboxProviderError,
  type MailboxAdapter,
  type ProviderContext,
} from "./types";

// Yahoo Mail over IMAP/SMTP with an OAuth token (XOAUTH2). Fixed servers: the
// owner never types a host, so nothing here is owner-controlled.
export const YAHOO_IMAP: MailServerEndpoint = {
  host: "imap.mail.yahoo.com",
  port: 993,
  secure: true,
};
export const YAHOO_SMTP: MailServerEndpoint = {
  host: "smtp.mail.yahoo.com",
  port: 465,
  secure: true,
};

const TIMEOUT_MS = 15_000;

const userinfoSchema = z.object({ email: z.email() });

/** The signed-in Yahoo account's address, from OpenID Connect userinfo. */
export async function yahooAddress(context: ProviderContext): Promise<string> {
  const response = await context.fetch(YAHOO_USERINFO, {
    headers: {
      authorization: `Bearer ${await oauthAccessToken(context)}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok)
    await failFromResponse(response, "Reading the Yahoo account");
  const parsed = userinfoSchema.safeParse(await response.json());
  if (!parsed.success)
    throw new MailboxProviderError(
      "permanent",
      "Yahoo didn't share the account's email address. Allow the Email permission on the Yahoo app.",
    );
  return parsed.data.email.toLowerCase();
}

/**
 * Runs one IMAP/SMTP exchange signed in as `address`. A rejected token is
 * refreshed once and tried again, so an access token Yahoo has already
 * retired doesn't ask the owner to reconnect; a second rejection does.
 */
export async function withYahooLogin<T>(
  context: ProviderContext,
  address: string,
  work: (login: MailLogin) => Promise<T>,
): Promise<T> {
  const login = async (force: boolean): Promise<MailLogin> => ({
    username: address,
    accessToken: await oauthAccessToken(context, Date.now(), { force }),
  });
  try {
    return await work(await login(false));
  } catch (error) {
    if (!(error instanceof MailboxProviderError) || error.kind !== "auth")
      throw error;
    try {
      return await work(await login(true));
    } catch (retryError) {
      if (
        retryError instanceof MailboxProviderError &&
        retryError.kind === "auth"
      )
        throw new MailboxProviderError(
          "auth",
          "Yahoo turned down the mail login. Reconnect the mailbox.",
        );
      throw retryError;
    }
  }
}

function yahooMailbox(context: ProviderContext): string {
  if (context.credentials.provider !== "yahoo")
    throw new MailboxProviderError("permanent", "Not a Yahoo mailbox.");
  return context.mailbox.address;
}

export const yahooAdapter: MailboxAdapter = {
  async listFolders(context) {
    return withYahooLogin(context, yahooMailbox(context), (login) =>
      listImapFolders(YAHOO_IMAP, login),
    );
  },
  async send(context, email) {
    return withYahooLogin(context, yahooMailbox(context), (login) =>
      // Yahoo's SMTP files every message in Sent itself.
      sendWithSentCopy(YAHOO_IMAP, YAHOO_SMTP, login, email, {
        saveSentCopy: false,
      }),
    );
  },
  async sync(context, state) {
    return withYahooLogin(context, yahooMailbox(context), (login) =>
      syncImapFolder(YAHOO_IMAP, login, context, state),
    );
  },
};
