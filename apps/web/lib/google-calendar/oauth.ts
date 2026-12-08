import "server-only";
import crypto from "node:crypto";
import * as z from "zod";
import {
  createRemoteJWKSet,
  customFetch,
  jwtVerify,
  type RemoteJWKSet,
} from "jose";
import { decryptSecret, encryptSecret } from "../crypto/secrets.ts";
import { env } from "@/platform/config/env";

// Google endpoints and scopes verified against the Google primary docs:
// https://developers.google.com/identity/protocols/oauth2/web-server,
// https://developers.google.com/workspace/calendar/api/auth and
// https://developers.google.com/identity/openid-connect/openid-connect
// (the OpenID Connect flow confirms which Google account a token grant is for).
const AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
// Google's OpenID Connect discovery publishes exactly this JWKS and issuer.
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"] as const;

// The `openid` scope is the minimum OIDC grant: it only yields an ID token
// with the account's `sub`, no profile or email claims.
const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events.owned",
  "https://www.googleapis.com/auth/calendar.events.freebusy",
] as const;
// Asked for but not required: it lets the console list the account's other
// calendars. A grant without it still books and checks availability.
const OPTIONAL_SCOPES = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
] as const;
const AUTHORIZATION_SCOPE = [
  ...CALENDAR_SCOPES,
  ...OPTIONAL_SCOPES,
  "openid",
].join(" ");

const TRANSACTION_LIFETIME_MS = 10 * 60 * 1000;
const TOKEN_TIMEOUT_MS = 15_000;

export type GoogleCalendarFetch = typeof fetch;

const oauthConfigSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  redirectUri: z.string().url(),
});

const oauthTransactionSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  redirectUri: z.string().url(),
  clientId: z.string().min(1),
  ownerId: z.string().min(1),
  workspaceId: z.string().uuid(),
  expiresAt: z.number().int().positive(),
  // The same registered callback serves Calendar and Drive; the sealed state
  // decides which flow completes. Defaults keep older cookies valid.
  purpose: z.enum(["calendar", "drive"]).default("calendar"),
});

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  token_type: z.string().optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

const tokenErrorSchema = z.object({
  // Bounded before any use; only allowlisted codes are ever surfaced.
  error: z.string().min(1).max(64),
});

/**
 * Provider token-error codes this app acts on locally: `invalid_grant` maps a
 * revoked refresh token to the reconnect flow. Everything else — including
 * unlisted codes and descriptions — becomes a generic safe error.
 */
const KNOWN_TOKEN_ERROR_CODES = new Set(["invalid_grant"]);

export type GoogleCalendarTokenSet = {
  accessToken: string;
  /** Google omits this on reauthorization; keep the previously stored one. */
  refreshToken: string;
  scopes: string[];
  /** The verified Google account the grant belongs to. */
  subject: string;
  expiresAt: number;
};

export type GoogleCalendarOAuthTransaction = z.infer<
  typeof oauthTransactionSchema
>;
/** Tokens straight out of a token response, before the refresh-token merge. */
export type FreshGoogleCalendarTokens = {
  accessToken: string;
  refreshToken: string | null;
  scopes: string[];
  subject: string;
  expiresAt: number;
};
type GoogleOAuthConfig = z.infer<typeof oauthConfigSchema>;

/** Cryptographically verifies an ID token and returns its `sub`. */
export type GoogleIdTokenVerifier = (
  idToken: string,
  expectedNonce: string,
) => Promise<string>;

export function googleCalendarOAuthConfigured(): boolean {
  try {
    oauthConfig();
    return true;
  } catch {
    return false;
  }
}

function oauthConfig(): GoogleOAuthConfig {
  const parsed = oauthConfigSchema.safeParse({
    clientId: env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: env.GOOGLE_OAUTH_REDIRECT_URI,
  });
  if (!parsed.success) {
    throw new Error(
      "Google Calendar sign-in needs GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REDIRECT_URI.",
    );
  }
  const redirect = new URL(parsed.data.redirectUri);
  if (
    redirect.pathname !== "/auth/google-calendar/callback" ||
    (process.env["NODE_ENV"] === "production" && redirect.protocol !== "https:")
  ) {
    throw new Error(
      "Google's registered callback URL is not valid for this app.",
    );
  }
  return parsed.data;
}

export function createGoogleOAuthTransaction(
  input: { ownerId: string; workspaceId: string },
  purpose: "calendar" | "drive" = "calendar",
): GoogleCalendarOAuthTransaction {
  const config = oauthConfig();
  return {
    state: crypto.randomBytes(32).toString("base64url"),
    nonce: crypto.randomBytes(32).toString("base64url"),
    redirectUri: config.redirectUri,
    clientId: config.clientId,
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    expiresAt: Date.now() + TRANSACTION_LIFETIME_MS,
    purpose,
  };
}

export function createGoogleCalendarTransaction(input: {
  ownerId: string;
  workspaceId: string;
}): GoogleCalendarOAuthTransaction {
  return createGoogleOAuthTransaction(input, "calendar");
}

export function sealGoogleCalendarTransaction(
  transaction: GoogleCalendarOAuthTransaction,
): string {
  const encrypted = encryptSecret(JSON.stringify(transaction));
  return Buffer.from(JSON.stringify(encrypted)).toString("base64url");
}

export function openSealedGoogleCalendarTransaction(
  cookieValue: string,
): GoogleCalendarOAuthTransaction | null {
  try {
    const encrypted = z
      .object({
        ciphertext: z.string(),
        iv: z.string(),
        tag: z.string(),
      })
      .parse(JSON.parse(Buffer.from(cookieValue, "base64url").toString()));
    const value = decryptSecret(
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.tag,
    );
    const transaction = oauthTransactionSchema.safeParse(JSON.parse(value));
    if (!transaction.success || transaction.data.expiresAt <= Date.now()) {
      return null;
    }
    return transaction.data;
  } catch {
    return null;
  }
}

export function googleCalendarAuthorizationUrl(
  transaction: GoogleCalendarOAuthTransaction,
): string {
  const config = oauthConfig();
  if (
    transaction.clientId !== config.clientId ||
    transaction.redirectUri !== config.redirectUri
  ) {
    throw new Error(
      "Google Calendar sign-in configuration changed; start again.",
    );
  }
  const authorization = new URL(AUTHORIZATION_ENDPOINT);
  authorization.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: AUTHORIZATION_SCOPE,
    access_type: "offline",
    state: transaction.state,
    nonce: transaction.nonce,
  }).toString();
  return authorization.toString();
}

function clientAuthHeader(config: GoogleOAuthConfig): string {
  const encoded = (value: string) =>
    new URLSearchParams({ value }).toString().slice("value=".length);
  return `Basic ${Buffer.from(
    `${encoded(config.clientId)}:${encoded(config.clientSecret)}`,
  ).toString("base64")}`;
}

/**
 * Errors carry Google's short code only; never descriptions, response bodies,
 * tokens, or raw cause messages.
 */
async function tokenRequest(
  body: URLSearchParams,
  config: GoogleOAuthConfig,
  fetchImpl: GoogleCalendarFetch,
): Promise<z.infer<typeof tokenResponseSchema>> {
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
        authorization: clientAuthHeader(config),
      },
      body,
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch {
    throw new Error("Google's token request did not respond.");
  }
  if (!response.ok) {
    const parsed = tokenErrorSchema.safeParse(
      await response.json().catch(() => null),
    );
    const code =
      parsed.success && KNOWN_TOKEN_ERROR_CODES.has(parsed.data.error)
        ? parsed.data.error
        : String(response.status);
    throw new Error(`Google rejected the token request (${code}).`);
  }
  const parsed = tokenResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success) throw new Error("Google returned invalid token data.");
  return parsed.data;
}

function grantedScopes(scope: string | undefined): string[] {
  return (scope ?? "").split(/\s+/).filter(Boolean);
}

function assertRequiredScopes(scopes: string[]): void {
  if (!CALENDAR_SCOPES.every((required) => scopes.includes(required))) {
    throw new Error(
      "Google did not grant the required Calendar scopes; connect again.",
    );
  }
}

let globalJwks: RemoteJWKSet | null = null;

/**
 * The production verifier: signature via Google's JWKS, then `iss`, `aud`,
 * `nonce`, and expiry are checked before the `sub` is trusted. The JWKS
 * resolver is cached only for the platform `fetch`; injected fetch
 * implementations (tests) get a fresh resolver.
 */
async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string,
  fetchImpl: GoogleCalendarFetch = fetch,
): Promise<string> {
  const config = oauthConfig();
  const jwks =
    fetchImpl === fetch
      ? (globalJwks ??= createRemoteJWKSet(new URL(JWKS_URL), {
          timeoutDuration: TOKEN_TIMEOUT_MS,
        }))
      : createRemoteJWKSet(new URL(JWKS_URL), {
          timeoutDuration: TOKEN_TIMEOUT_MS,
          [customFetch]: (url, options) => fetchImpl(url, options),
        });
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: [...ISSUERS],
      audience: config.clientId,
      requiredClaims: ["sub", "exp", "iat", "nonce"],
      clockTolerance: 5,
    });
    if (typeof payload.sub !== "string" || payload.nonce !== expectedNonce) {
      throw new Error("unexpected claims");
    }
    return payload.sub;
  } catch {
    throw new Error("Google did not confirm the connected account.");
  }
}

export async function exchangeGoogleCalendarCode(
  input: {
    code: string;
    transaction: GoogleCalendarOAuthTransaction;
  },
  deps: {
    fetchImpl?: GoogleCalendarFetch;
    verifyIdToken?: GoogleIdTokenVerifier;
  } = {},
): Promise<FreshGoogleCalendarTokens> {
  const config = oauthConfig();
  if (
    input.transaction.clientId !== config.clientId ||
    input.transaction.redirectUri !== config.redirectUri
  ) {
    throw new Error("Google returned a different client or callback.");
  }
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
    }),
    config,
    deps.fetchImpl ?? fetch,
  );
  if (!tokens.scope) {
    throw new Error("Google did not grant the required Calendar scopes.");
  }
  const scopes = grantedScopes(tokens.scope);
  assertRequiredScopes(scopes);
  if (!tokens.id_token) {
    throw new Error("Google did not confirm the connected account.");
  }
  const verifyIdToken =
    deps.verifyIdToken ??
    ((idToken: string, expectedNonce: string) =>
      verifyGoogleIdToken(idToken, expectedNonce, deps.fetchImpl ?? fetch));
  const subject = await verifyIdToken(tokens.id_token, input.transaction.nonce);
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? null,
    scopes,
    subject,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

/**
 * Applies the fresh tokens to the previously stored ones. Google omits the
 * refresh token on reauthorization; the previous one may only be kept when
 * the verified subject proves it is still the same Google account. A fresh
 * refresh token is an explicit new grant and may replace the old connection.
 */
export function mergeFreshTokens(
  previous: GoogleCalendarTokenSet | null,
  fresh: FreshGoogleCalendarTokens,
): GoogleCalendarTokenSet | null {
  if (!fresh.refreshToken) {
    if (previous && previous.subject !== fresh.subject) return null;
  }
  const refreshToken = fresh.refreshToken ?? previous?.refreshToken ?? null;
  if (!refreshToken) return null;
  return {
    accessToken: fresh.accessToken,
    refreshToken,
    scopes: fresh.scopes,
    subject: fresh.subject,
    expiresAt: fresh.expiresAt,
  };
}

export async function refreshGoogleCalendarTokens(
  stored: GoogleCalendarTokenSet,
  fetchImpl: GoogleCalendarFetch = fetch,
): Promise<GoogleCalendarTokenSet> {
  const config = oauthConfig();
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: stored.refreshToken,
      client_id: config.clientId,
    }),
    config,
    fetchImpl,
  );
  const scopes = tokens.scope ? grantedScopes(tokens.scope) : stored.scopes;
  assertRequiredScopes(scopes);
  return {
    accessToken: tokens.access_token,
    // Google only rotates refresh tokens sometimes; keep the stored one otherwise.
    refreshToken: tokens.refresh_token ?? stored.refreshToken,
    scopes,
    subject: stored.subject,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

/** Best effort; revoking a refresh token invalidates its access tokens too. */
export async function revokeGoogleCalendarToken(
  refreshToken: string,
  fetchImpl: GoogleCalendarFetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(REVOKE_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        token: refreshToken,
        token_type_hint: "refresh_token",
      }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
