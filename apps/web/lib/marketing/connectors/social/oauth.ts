import "server-only";
import crypto from "node:crypto";
import {
  consumeSocialOAuthState,
  createSocialOAuthState,
  getWorkspaceFeatures,
  markSocialInviteUsed,
  releaseSocialInvite,
  upsertSocialAccountWithTokens,
  type ConsumedSocialOAuthState,
} from "@systemcraft/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";
import { env } from "@/platform/config/env";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { assertSocialIntegration, socialIntegrationEnabled } from "@/lib/orpc/feature-guard";
import {
  missingSocialEnv,
  socialProvider,
  socialRedirectUri,
  type SocialOAuthConfig,
} from "./providers";
import { getSocialConnectorForAuth } from "./registry";
import { asNumber, asRecord, asString, type RefreshedTokens } from "../types";

const STATE_TTL_MS = 10 * 60 * 1000;

export function generateOAuthState(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Only the hash is stored, so a database read never yields a usable state. */
export function hashOAuthState(state: string): string {
  return crypto.createHash("sha256").update(state).digest("hex");
}

/** Cookie that ties a callback to the browser that started the flow. */
export function oauthBindingCookieName(platform: string): string {
  return `soc_oauth_${platform}`;
}

/**
 * Login-CSRF defence: the callback must come from the browser that began the
 * flow. The cookie holds HMAC(secret, state), so nothing extra is stored and
 * a state planted by an attacker never matches the victim's cookie.
 */
export function oauthBindingValue(state: string): string {
  const key = env.AGENT_CONFIG_SECRET;
  if (!key) throw new Error("AGENT_CONFIG_SECRET is not set.");
  return crypto
    .createHmac("sha256", `social-oauth-binding:${key}`)
    .update(state)
    .digest("base64url");
}

export function verifyOAuthBinding(
  state: string,
  cookieValue: string | null | undefined,
): boolean {
  if (!cookieValue) return false;
  try {
    const expected = Buffer.from(oauthBindingValue(state));
    const actual = Buffer.from(cookieValue);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function oauthBindingSetCookie(platform: string, state: string): string {
  return [
    `${oauthBindingCookieName(platform)}=${oauthBindingValue(state)}`,
    "Path=/auth/social",
    `Max-Age=${STATE_TTL_MS / 1000}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}

export function generatePkceVerifier(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

export function buildAuthorizeUrl(
  config: SocialOAuthConfig,
  input: { platform: string; state: string; verifier?: string },
): string {
  const clientId = config.clientId();
  if (!clientId) throw new Error("This network isn't configured.");
  const url = new URL(config.authorizeUrl);
  url.searchParams.set(config.clientIdParam, clientId);
  url.searchParams.set("redirect_uri", socialRedirectUri(input.platform));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scopes.join(config.scopeSeparator));
  url.searchParams.set("state", input.state);
  if (config.pkce && input.verifier) {
    url.searchParams.set("code_challenge", pkceChallenge(input.verifier));
    url.searchParams.set("code_challenge_method", "S256");
  }
  for (const [key, value] of Object.entries(config.authorizeParams ?? {})) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Creates single-use state and returns the provider URL to redirect to. */
export async function startSocialOAuth(input: {
  workspaceId: string;
  platform: string;
  inviteId?: string | null;
  now?: number;
}): Promise<{ url: string; bindingCookie: string }> {
  assertSocialIntegration(await getWorkspaceFeatures(input.workspaceId), input.platform);
  // Invite links get their own bucket, so an invitee retrying can't use up
  // the owner's connection attempts (the invite route also limits per IP).
  const limit = await checkSharedLimit({
    key: input.inviteId
      ? `social-oauth-start:invite:${input.inviteId}`
      : `social-oauth-start:${input.workspaceId}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    throw new Error("Too many connection attempts. Try again in a minute.");
  }
  const def = socialProvider(input.platform);
  if (!def?.oauth) throw new Error("This network doesn't use OAuth.");
  const missing = missingSocialEnv(def);
  if (missing.length > 0) {
    throw new Error(`Not configured: set ${missing.join(", ")}.`);
  }
  const state = generateOAuthState();
  const verifier = def.oauth.pkce ? generatePkceVerifier() : undefined;
  const encrypted = verifier ? encryptSecret(verifier) : undefined;
  await createSocialOAuthState(input.workspaceId, {
    platform: input.platform,
    stateHash: hashOAuthState(state),
    expiresAt: new Date((input.now ?? Date.now()) + STATE_TTL_MS).toISOString(),
    inviteId: input.inviteId ?? null,
    ...(encrypted
      ? {
          verifier: {
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            tag: encrypted.tag,
          },
        }
      : {}),
  });
  return {
    url: buildAuthorizeUrl(def.oauth, {
      platform: input.platform,
      state,
      ...(verifier ? { verifier } : {}),
    }),
    bindingCookie: oauthBindingSetCookie(input.platform, state),
  };
}

function parseTokenResponse(body: Record<string, unknown>): RefreshedTokens {
  const accessToken = asString(body["access_token"]);
  if (!accessToken) throw new Error("The provider returned no access token.");
  const refreshToken = asString(body["refresh_token"]);
  const expiresIn = asNumber(body["expires_in"], 0);
  return {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    ...(expiresIn > 0 ? { expiresIn } : {}),
  };
}

async function tokenRequest(
  config: SocialOAuthConfig,
  params: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<RefreshedTokens> {
  const clientId = config.clientId();
  const secret = config.clientSecret();
  if (!clientId || !secret) throw new Error("This network isn't configured.");
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  const body = new URLSearchParams(params);
  if (config.tokenClientAuth === "basic") {
    headers["Authorization"] =
      `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;
  } else {
    body.set(config.clientIdParam, clientId);
    body.set("client_secret", secret);
  }
  const response = await fetchImpl(config.tokenUrl, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) {
    // Status only: provider bodies can echo request parameters.
    throw new Error(`Token request failed (${response.status}).`);
  }
  try {
    return parseTokenResponse(asRecord(JSON.parse(text) as unknown));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("The provider")) {
      throw error;
    }
    throw new Error("The provider returned an unreadable token response.");
  }
}

export function exchangeSocialCode(
  platform: string,
  code: string,
  verifier: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshedTokens> {
  const config = socialProvider(platform)?.oauth;
  if (!config) throw new Error("This network doesn't use OAuth.");
  return tokenRequest(
    config,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: socialRedirectUri(platform),
      ...(verifier ? { code_verifier: verifier } : {}),
    },
    fetchImpl,
  );
}

const GRAPH_TOKEN_URL = "https://graph.facebook.com/v27.0/oauth/access_token";
const THREADS_BASE = "https://graph.threads.net";

async function graphTokenRequest(
  url: string,
  params: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<RefreshedTokens> {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  const response = await fetchImpl(target, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) {
    // Status only: provider bodies can echo request parameters.
    throw new Error(`Token request failed (${response.status}).`);
  }
  try {
    return parseTokenResponse(asRecord(JSON.parse(text) as unknown));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("The provider")) {
      throw error;
    }
    throw new Error("The provider returned an unreadable token response.");
  }
}

/** Networks whose short-lived code token must be traded for a long-lived one. */
export function needsLongLivedExchange(platform: string): boolean {
  return platform === "facebook" || platform === "instagram" || platform === "threads";
}

/**
 * Meta: `fb_exchange_token` turns the ~1h user token into a ~60d one, and Page
 * tokens derived from it do not expire. Threads: `th_exchange_token`.
 */
export function exchangeLongLivedToken(
  platform: string,
  shortLived: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshedTokens> {
  const config = socialProvider(platform)?.oauth;
  const clientId = config?.clientId();
  const secret = config?.clientSecret();
  if (!config || !clientId || !secret) throw new Error("This network isn't configured.");
  if (platform === "threads") {
    return graphTokenRequest(
      `${THREADS_BASE}/access_token`,
      { grant_type: "th_exchange_token", client_secret: secret, access_token: shortLived },
      fetchImpl,
    );
  }
  return graphTokenRequest(
    GRAPH_TOKEN_URL,
    {
      grant_type: "fb_exchange_token",
      client_id: clientId,
      client_secret: secret,
      fb_exchange_token: shortLived,
    },
    fetchImpl,
  );
}

/** Whether stored credentials can be renewed (Threads/Meta renew the access token itself). */
export function canRefreshSocialAuth(
  platform: string,
  auth: { accessToken: string; refreshToken?: string | undefined },
): boolean {
  return needsLongLivedExchange(platform) ? Boolean(auth.accessToken) : Boolean(auth.refreshToken);
}

/** Renews an account's credentials, picking the right mechanism per network. */
export function renewSocialAuth(
  platform: string,
  auth: { accessToken: string; refreshToken?: string | undefined },
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshedTokens> {
  if (platform === "threads") {
    return graphTokenRequest(
      `${THREADS_BASE}/refresh_access_token`,
      { grant_type: "th_refresh_token", access_token: auth.accessToken },
      fetchImpl,
    );
  }
  if (platform === "facebook" || platform === "instagram") {
    return exchangeLongLivedToken(platform, auth.accessToken, fetchImpl);
  }
  if (!auth.refreshToken) throw new Error("No refresh token is stored.");
  return refreshSocialTokens(platform, auth.refreshToken, fetchImpl);
}

export function refreshSocialTokens(
  platform: string,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshedTokens> {
  const config = socialProvider(platform)?.oauth;
  if (!config) throw new Error("This network can't refresh tokens.");
  return tokenRequest(
    config,
    { grant_type: "refresh_token", refresh_token: refreshToken },
    fetchImpl,
  );
}

export type SocialOAuthCompletion =
  | { ok: true; accounts: number; platform: string; invited: boolean }
  | { ok: false; reason: "state" | "exchange" | "accounts" };

/**
 * Callback half of the flow. The state row is consumed first, atomically, so
 * a replayed or expired callback does nothing and never reaches the provider.
 */
export async function completeSocialOAuth(
  platform: string,
  state: string,
  code: string,
  deps: { fetch?: typeof fetch; binding?: string | null } = {},
): Promise<SocialOAuthCompletion & { workspaceId?: string }> {
  // The starting browser must be the one finishing the flow (login CSRF).
  if (!verifyOAuthBinding(state, deps.binding)) {
    return { ok: false, reason: "state" };
  }
  const consumed: ConsumedSocialOAuthState | null =
    await consumeSocialOAuthState(hashOAuthState(state));
  if (!consumed || consumed.platform !== platform) {
    return { ok: false, reason: "state" };
  }
  if (!socialIntegrationEnabled(await getWorkspaceFeatures(consumed.workspaceId), platform)) {
    return { ok: false, reason: "state" };
  }
  const verifier = consumed.verifier
    ? decryptSecret(
        consumed.verifier.ciphertext,
        consumed.verifier.iv,
        consumed.verifier.tag,
      )
    : undefined;
  // Claim the invite BEFORE any provider call or stored token, atomically and
  // only while it is still pending and unexpired; a lost race aborts without
  // saving anything. If the connection then fails before any account is
  // saved, the claim is handed back so the invite link can be retried.
  const inviteId = consumed.inviteId;
  if (inviteId) {
    const claimed = await markSocialInviteUsed(consumed.workspaceId, inviteId);
    if (!claimed) return { ok: false, reason: "state" };
  }
  let savedAny = false;
  const releaseInvite = async () => {
    if (inviteId && !savedAny) {
      await releaseSocialInvite(consumed.workspaceId, inviteId).catch(() => false);
    }
  };
  let tokens: RefreshedTokens;
  try {
    tokens = await exchangeSocialCode(platform, code, verifier, deps.fetch);
    if (needsLongLivedExchange(platform)) {
      tokens = await exchangeLongLivedToken(platform, tokens.accessToken, deps.fetch);
    }
  } catch {
    await releaseInvite();
    return { ok: false, reason: "exchange", workspaceId: consumed.workspaceId };
  }
  try {
    const connector = getSocialConnectorForAuth(platform, {
      accessToken: tokens.accessToken,
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    });
    const accounts = await connector.listAccounts();
    for (const account of accounts) {
      if (!account.externalId) continue;
      // Page-scoped networks hand back a token per account. Page tokens
      // derived from a long-lived user token never expire, so they carry no
      // expiry and no refresh token.
      const pageToken = asString(asRecord(account.raw)["access_token"]);
      await saveAccountTokens(
        consumed.workspaceId,
        platform,
        account,
        pageToken
          ? { accessToken: pageToken }
          : {
              accessToken: tokens.accessToken,
              ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
              ...(tokens.expiresIn ? { expiresIn: tokens.expiresIn } : {}),
            },
      );
      savedAny = true;
    }
    return {
      ok: true,
      accounts: accounts.length,
      platform,
      invited: Boolean(consumed.inviteId),
      workspaceId: consumed.workspaceId,
    };
  } catch {
    await releaseInvite();
    return { ok: false, reason: "accounts", workspaceId: consumed.workspaceId };
  }
}

export async function saveAccountTokens(
  workspaceId: string,
  platform: string,
  account: {
    externalId: string;
    name: string;
    capabilities: {
      supportsSchedule: boolean;
      supportsMedia: boolean;
      supportsInsights: boolean;
    };
  },
  tokens: RefreshedTokens,
): Promise<void> {
  const encrypted = encryptSecret(
    JSON.stringify({
      accessToken: tokens.accessToken,
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
      accountId: account.externalId,
    }),
  );
  await upsertSocialAccountWithTokens(workspaceId, {
    platform,
    externalId: account.externalId,
    name: account.name,
    capabilities: account.capabilities,
    tokens: {
      encryptedTokens: encrypted.ciphertext,
      tokenIv: encrypted.iv,
      tokenTag: encrypted.tag,
      tokenExpiresAt: tokens.expiresIn
        ? new Date(Date.now() + tokens.expiresIn * 1000).toISOString()
        : null,
    },
  });
}
