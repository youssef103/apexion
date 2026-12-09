import "server-only";
import crypto from "node:crypto";
import {
  oauthMailboxProviderSchema,
  type OAuthMailboxProvider,
} from "@systemcraft/shared";
import * as z from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";
import { env } from "@/platform/config/env";

// Endpoints and scopes, checked against the providers' primary docs:
// Microsoft identity platform v2 + Graph mail permissions
// (https://learn.microsoft.com/graph/permissions-reference), Google OAuth 2.0
// for web servers + Gmail API scopes
// (https://developers.google.com/workspace/gmail/api/auth/scopes), and Yahoo
// OAuth 2.0 / OpenID Connect (https://developer.yahoo.com/oauth2/guide/).
// gmail.modify is a restricted scope: until Google verifies the app (with a
// CASA security assessment) the consent screen warns and caps users at 100.
// Yahoo's mail-w is restricted too: it works only after Yahoo approves the
// app's Mail API access request.
type ProviderConfig = {
  /** Owner-facing name in errors. */
  label: string;
  authorize: string;
  token: string;
  scopes: readonly string[];
  /**
   * The scope the token response must list. Null when the provider doesn't
   * echo scopes (Yahoo): the connect flow proves access with a real IMAP
   * login before saving instead.
   */
  requiredScope: string | null;
  /** Yahoo doesn't document PKCE; there the sealed state cookie stands alone. */
  pkce: boolean;
};

const PROVIDERS = {
  outlook: {
    label: "Microsoft",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["offline_access", "User.Read", "Mail.ReadWrite", "Mail.Send"],
    requiredScope: "mail.send",
    pkce: true,
  },
  google: {
    label: "Google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/gmail.modify"],
    requiredScope: "https://www.googleapis.com/auth/gmail.modify",
    pkce: true,
  },
  yahoo: {
    label: "Yahoo",
    authorize: "https://api.login.yahoo.com/oauth2/request_auth",
    token: "https://api.login.yahoo.com/oauth2/get_token",
    // openid + email name the account; mail-w reads and sends (IMAP/SMTP).
    scopes: ["openid", "email", "mail-w"],
    requiredScope: null,
    pkce: false,
  },
} as const satisfies Record<OAuthMailboxProvider, ProviderConfig>;

/** Yahoo's OpenID Connect userinfo: the signed-in account's address. */
export const YAHOO_USERINFO = "https://api.login.yahoo.com/openid/v1/userinfo";

const GOOGLE_REVOKE = "https://oauth2.googleapis.com/revoke";
const LIFETIME_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 15_000;

export const MAILBOX_OAUTH_COOKIE =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-mailbox-oauth"
    : "systemcraft-mailbox-oauth";

const transactionSchema = z.object({
  provider: oauthMailboxProviderSchema,
  state: z.string().min(32),
  verifier: z.string().min(43),
  redirectUri: z.url(),
  ownerId: z.string().min(1),
  workspaceId: z.uuid(),
  expiresAt: z.number().int().positive(),
});
export type MailboxOAuthTransaction = z.infer<typeof transactionSchema>;

export type MailboxTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

/** The provider no longer accepts the saved refresh token; sign in again. */
export class MailboxReconnectError extends Error {
  constructor(provider: OAuthMailboxProvider) {
    super(
      `${PROVIDERS[provider].label} no longer accepts this connection. Reconnect the mailbox.`,
    );
    this.name = "MailboxReconnectError";
  }
}

const CLIENT_ENV = {
  outlook: ["MICROSOFT_OAUTH_CLIENT_ID", "MICROSOFT_OAUTH_CLIENT_SECRET"],
  google: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  yahoo: ["YAHOO_OAUTH_CLIENT_ID", "YAHOO_OAUTH_CLIENT_SECRET"],
} as const satisfies Record<OAuthMailboxProvider, readonly [string, string]>;

function clientFor(provider: OAuthMailboxProvider): {
  clientId: string;
  clientSecret: string;
} | null {
  const [idKey, secretKey] = CLIENT_ENV[provider];
  const clientId = env[idKey];
  const clientSecret = env[secretKey];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function requireClient(provider: OAuthMailboxProvider) {
  const client = clientFor(provider);
  if (!client) {
    const [idKey, secretKey] = CLIENT_ENV[provider];
    throw new Error(
      `${PROVIDERS[provider].label} sign-in needs ${idKey} and ${secretKey}.`,
    );
  }
  return client;
}

/**
 * The callback is derived from the app origin, so the same OAuth client the
 * calendars use only needs this extra redirect URI registered.
 */
export function mailboxRedirectUri(provider: OAuthMailboxProvider): string {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("NEXT_PUBLIC_APP_URL is not set.");
  const url = new URL(`/auth/mailboxes/${provider}/callback`, origin);
  if (process.env["NODE_ENV"] === "production" && url.protocol !== "https:") {
    throw new Error("Mailbox sign-in needs an https app origin.");
  }
  return url.toString();
}

export function mailboxOAuthConfigured(
  provider: OAuthMailboxProvider,
): boolean {
  return clientFor(provider) !== null && !!process.env["NEXT_PUBLIC_APP_URL"];
}

export function createMailboxTransaction(input: {
  provider: OAuthMailboxProvider;
  ownerId: string;
  workspaceId: string;
}): MailboxOAuthTransaction {
  return {
    provider: input.provider,
    state: crypto.randomBytes(32).toString("base64url"),
    verifier: crypto.randomBytes(48).toString("base64url"),
    redirectUri: mailboxRedirectUri(input.provider),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    expiresAt: Date.now() + LIFETIME_MS,
  };
}

export function mailboxAuthorizationUrl(
  transaction: MailboxOAuthTransaction,
): string {
  const provider = PROVIDERS[transaction.provider];
  const url = new URL(provider.authorize);
  url.searchParams.set(
    "client_id",
    requireClient(transaction.provider).clientId,
  );
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", transaction.redirectUri);
  url.searchParams.set("scope", provider.scopes.join(" "));
  url.searchParams.set("state", transaction.state);
  if (provider.pkce) {
    url.searchParams.set(
      "code_challenge",
      crypto
        .createHash("sha256")
        .update(transaction.verifier)
        .digest("base64url"),
    );
    url.searchParams.set("code_challenge_method", "S256");
  }
  switch (transaction.provider) {
    case "google":
      // Offline access plus a forced consent screen is what makes Google
      // return a refresh token on every connect.
      url.searchParams.set("access_type", "offline");
      url.searchParams.set("prompt", "consent");
      url.searchParams.set("include_granted_scopes", "false");
      break;
    case "outlook":
      url.searchParams.set("response_mode", "query");
      url.searchParams.set("prompt", "select_account");
      break;
    case "yahoo":
      // Yahoo's OpenID Connect sign-in expects a nonce. The ID token isn't
      // relied on (the address comes from userinfo), so one derived from
      // the state is enough.
      url.searchParams.set(
        "nonce",
        crypto
          .createHash("sha256")
          .update(`nonce:${transaction.state}`)
          .digest("base64url"),
      );
      break;
    default: {
      const unhandled: never = transaction.provider;
      throw new Error(`Unknown mailbox provider ${String(unhandled)}`);
    }
  }
  return url.toString();
}

/** The cookie value; only this server can read it. */
export function sealMailboxTransaction(
  transaction: MailboxOAuthTransaction,
): string {
  return Buffer.from(
    JSON.stringify(encryptSecret(JSON.stringify(transaction))),
  ).toString("base64url");
}

export function openMailboxTransaction(
  cookie: string,
  now = Date.now(),
): MailboxOAuthTransaction | null {
  try {
    const sealed = z
      .object({ ciphertext: z.string(), iv: z.string(), tag: z.string() })
      .parse(JSON.parse(Buffer.from(cookie, "base64url").toString()));
    const transaction = transactionSchema.parse(
      JSON.parse(decryptSecret(sealed.ciphertext, sealed.iv, sealed.tag)),
    );
    return transaction.expiresAt > now ? transaction : null;
  } catch {
    return null;
  }
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

async function tokenRequest(
  provider: OAuthMailboxProvider,
  body: Record<string, string>,
  doFetch: typeof fetch,
): Promise<z.infer<typeof tokenSchema>> {
  const { clientId, clientSecret } = requireClient(provider);
  const response = await doFetch(PROVIDERS[provider].token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      ...body,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    if (
      error &&
      typeof error === "object" &&
      "error" in error &&
      error.error === "invalid_grant"
    ) {
      throw new MailboxReconnectError(provider);
    }
    throw new Error("The mail provider's sign-in failed.");
  }
  return tokenSchema.parse(await response.json());
}

function toTokens(
  response: z.infer<typeof tokenSchema>,
  fallbackRefresh: string | null,
  now: number,
): MailboxTokens {
  const refreshToken = response.refresh_token ?? fallbackRefresh;
  if (!refreshToken)
    throw new Error("The provider didn't grant offline access.");
  return {
    accessToken: response.access_token,
    refreshToken,
    expiresAt: now + response.expires_in * 1000,
  };
}

export async function exchangeMailboxCode(
  code: string,
  transaction: MailboxOAuthTransaction,
  doFetch: typeof fetch = fetch,
  now = Date.now(),
): Promise<MailboxTokens> {
  const provider = PROVIDERS[transaction.provider];
  const response = await tokenRequest(
    transaction.provider,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: transaction.redirectUri,
      ...(provider.pkce ? { code_verifier: transaction.verifier } : {}),
      ...(transaction.provider === "outlook"
        ? { scope: provider.scopes.join(" ") }
        : {}),
    },
    doFetch,
  );
  const required = provider.requiredScope;
  if (required !== null) {
    const granted = (response.scope ?? "").toLowerCase().split(" ");
    if (!granted.some((scope) => scope.endsWith(required))) {
      throw new Error("The mailbox permission wasn't granted.");
    }
  }
  return toTokens(response, null, now);
}

export async function refreshMailboxTokens(
  provider: OAuthMailboxProvider,
  refreshToken: string,
  doFetch: typeof fetch = fetch,
  now = Date.now(),
): Promise<MailboxTokens> {
  return toTokens(
    await tokenRequest(
      provider,
      {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        ...(provider === "outlook"
          ? { scope: PROVIDERS.outlook.scopes.join(" ") }
          : {}),
        // Yahoo wants the registered redirect URI on refreshes too.
        ...(provider === "yahoo"
          ? { redirect_uri: mailboxRedirectUri("yahoo") }
          : {}),
      },
      doFetch,
    ),
    refreshToken,
    now,
  );
}

/**
 * Google revokes the whole grant. Microsoft and Yahoo have no per-app token
 * revocation endpoint; forgetting the tokens and removing the subscription is the most
 * this app can do there, and the owner can remove the app's access in their
 * Microsoft or Yahoo account.
 */
export async function revokeMailboxGrant(
  provider: OAuthMailboxProvider,
  refreshToken: string,
  doFetch: typeof fetch = fetch,
): Promise<void> {
  if (provider !== "google") return;
  await doFetch(GOOGLE_REVOKE, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined);
}
