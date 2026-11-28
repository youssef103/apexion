import "server-only";
import crypto from "node:crypto";
import {
  clearOpenAITokens,
  getAgentConfig,
  replaceOpenAITokensIfCurrent,
  upsertAgentConfig,
} from "@systemcraft/db";
import { AGENT_MODELS, OPENAI_BASE_URL } from "@systemcraft/shared";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

const ISSUER = "https://auth.openai.com";
const DISCOVERY_URL = `${ISSUER}/.well-known/openid-configuration`;
const RESOURCE = "https://api.openai.com/v1";
const REQUIRED_SCOPES = [
  "chatgpt.tokens.use.direct",
  "offline_access",
  "resource.invoke",
] as const;
const TRANSACTION_LIFETIME_MS = 10 * 60 * 1000;
const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000;

const oauthConfigSchema = z.object({
  clientId: z.string().min(1),
  redirectUri: z.string().url(),
  hostId: z.string().min(1),
  clientSecret: z.string().min(1).optional(),
});

const oauthTransactionSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  redirectUri: z.string().url(),
  clientId: z.string().min(1),
  ownerId: z.string().min(1),
  workspaceId: z.string().uuid(),
  expiresAt: z.number().int().positive(),
});

const discoverySchema = z.object({
  issuer: z.string().url(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url(),
  revocation_endpoint: z.string().url().optional(),
});

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  token_type: z.string().optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

const tokenSetSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  clientId: z.string().min(1),
  subject: z.string().min(1),
  scopes: z.array(z.string()),
  expiresAt: z.number().int().positive(),
});

export type OpenAIOAuthTransaction = z.infer<typeof oauthTransactionSchema>;
export type OpenAITokenSet = z.infer<typeof tokenSetSchema>;
type OpenAIOAuthConfig = z.infer<typeof oauthConfigSchema>;
type OpenAIDiscovery = z.infer<typeof discoverySchema>;

let discoveryPromise: Promise<OpenAIDiscovery> | null = null;
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function openAIOAuthConfigured(): boolean {
  try {
    oauthConfig();
    return true;
  } catch {
    return false;
  }
}

function oauthConfig(): OpenAIOAuthConfig {
  const parsed = oauthConfigSchema.safeParse({
    clientId: process.env["OPENAI_OAUTH_CLIENT_ID"],
    redirectUri: process.env["OPENAI_OAUTH_REDIRECT_URI"],
    hostId: process.env["OPENAI_OAUTH_HOST_ID"],
    ...(process.env["OPENAI_OAUTH_CLIENT_SECRET"]
      ? { clientSecret: process.env["OPENAI_OAUTH_CLIENT_SECRET"] }
      : {}),
  });
  if (!parsed.success) {
    throw new Error(
      "OpenAI sign-in needs OPENAI_OAUTH_CLIENT_ID, OPENAI_OAUTH_REDIRECT_URI, and OPENAI_OAUTH_HOST_ID.",
    );
  }
  const redirect = new URL(parsed.data.redirectUri);
  if (
    redirect.pathname !== "/auth/openai/callback" ||
    (process.env["NODE_ENV"] === "production" && redirect.protocol !== "https:")
  ) {
    throw new Error(
      "OpenAI's registered callback URL is not valid for this app.",
    );
  }
  return parsed.data;
}

async function openAIDiscovery(): Promise<OpenAIDiscovery> {
  if (!discoveryPromise) {
    discoveryPromise = fetch(DISCOVERY_URL, {
      signal: AbortSignal.timeout(10000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("OpenAI sign-in discovery failed.");
        const parsed = discoverySchema.safeParse(await response.json());
        if (!parsed.success || parsed.data.issuer !== ISSUER) {
          throw new Error(
            "OpenAI sign-in discovery returned invalid metadata.",
          );
        }
        return parsed.data;
      })
      .catch((error: unknown) => {
        discoveryPromise = null;
        throw error;
      });
  }
  return discoveryPromise;
}

export function createOpenAIOAuthTransaction(input: {
  ownerId: string;
  workspaceId: string;
}): OpenAIOAuthTransaction {
  const config = oauthConfig();
  const verifier = crypto.randomBytes(64).toString("base64url");
  return {
    state: crypto.randomBytes(32).toString("base64url"),
    nonce: crypto.randomBytes(32).toString("base64url"),
    codeVerifier: verifier,
    redirectUri: config.redirectUri,
    clientId: config.clientId,
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    expiresAt: Date.now() + TRANSACTION_LIFETIME_MS,
  };
}

export function sealOpenAIOAuthTransaction(
  transaction: OpenAIOAuthTransaction,
): string {
  const encrypted = encryptSecret(JSON.stringify(transaction));
  return Buffer.from(JSON.stringify(encrypted)).toString("base64url");
}

export function openSealedOpenAIOAuthTransaction(
  cookieValue: string,
): OpenAIOAuthTransaction | null {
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

export async function openAIAuthorizationUrl(
  transaction: OpenAIOAuthTransaction,
): Promise<string> {
  const [config, discovery] = [oauthConfig(), await openAIDiscovery()];
  if (
    transaction.clientId !== config.clientId ||
    transaction.redirectUri !== config.redirectUri
  ) {
    throw new Error("OpenAI sign-in configuration changed; start again.");
  }
  const challenge = crypto
    .createHash("sha256")
    .update(transaction.codeVerifier)
    .digest("base64url");
  const authorization = new URL(discovery.authorization_endpoint);
  authorization.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope:
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    resource: RESOURCE,
    state: transaction.state,
    nonce: transaction.nonce,
    code_challenge_method: "S256",
    code_challenge: challenge,
    ext_agent_host_id: config.hostId,
  }).toString();
  return authorization.toString();
}

function clientAuthHeaders(config: OpenAIOAuthConfig): Record<string, string> {
  if (!config.clientSecret) return {};
  const encodeFormValue = (value: string) =>
    new URLSearchParams({ value }).toString().slice("value=".length);
  const credentials = Buffer.from(
    `${encodeFormValue(config.clientId)}:${encodeFormValue(config.clientSecret)}`,
  ).toString("base64");
  return { Authorization: `Basic ${credentials}` };
}

async function tokenRequest(
  body: URLSearchParams,
  config: OpenAIOAuthConfig,
): Promise<z.infer<typeof tokenResponseSchema>> {
  const discovery = await openAIDiscovery();
  const response = await fetch(discovery.token_endpoint, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      ...clientAuthHeaders(config),
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`OpenAI token request failed (${response.status}).`);
  }
  const parsed = tokenResponseSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("OpenAI returned invalid token data.");
  return parsed.data;
}

export async function exchangeOpenAIOAuthCode(input: {
  code: string;
  transaction: OpenAIOAuthTransaction;
  returnedClientId: string | null;
}): Promise<OpenAITokenSet> {
  const config = oauthConfig();
  const { transaction } = input;
  if (
    transaction.clientId !== config.clientId ||
    transaction.redirectUri !== config.redirectUri ||
    (input.returnedClientId && input.returnedClientId !== transaction.clientId)
  ) {
    throw new Error("OpenAI returned a different client or callback.");
  }
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: transaction.redirectUri,
      client_id: transaction.clientId,
      code_verifier: transaction.codeVerifier,
      resource: RESOURCE,
    }),
    config,
  );
  if (!tokens.id_token || !tokens.refresh_token || !tokens.scope) {
    throw new Error("OpenAI did not grant ChatGPT plan access.");
  }
  const scopes = tokens.scope.split(/\s+/).filter(Boolean);
  if (!REQUIRED_SCOPES.every((scope) => scopes.includes(scope))) {
    throw new Error("OpenAI did not grant the required ChatGPT plan scopes.");
  }
  const discovery = await openAIDiscovery();
  jwks ??= createRemoteJWKSet(new URL(discovery.jwks_uri));
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    issuer: discovery.issuer,
    audience: transaction.clientId,
    requiredClaims: ["sub", "exp", "iat"],
    clockTolerance: 5,
  });
  if (
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.nonce !== transaction.nonce
  ) {
    throw new Error("OpenAI sign-in identity could not be verified.");
  }
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    clientId: transaction.clientId,
    subject: payload.sub,
    scopes,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

function readTokenSet(record: {
  encryptedOpenAITokens: string | null;
  openAITokenIv: string | null;
  openAITokenTag: string | null;
}): OpenAITokenSet | null {
  if (
    !record.encryptedOpenAITokens ||
    !record.openAITokenIv ||
    !record.openAITokenTag
  ) {
    return null;
  }
  try {
    return tokenSetSchema.parse(
      JSON.parse(
        decryptSecret(
          record.encryptedOpenAITokens,
          record.openAITokenIv,
          record.openAITokenTag,
        ),
      ),
    );
  } catch {
    throw new Error(
      "Saved ChatGPT credentials are invalid; reconnect the account.",
    );
  }
}

function sealTokenSet(tokens: OpenAITokenSet) {
  return encryptSecret(JSON.stringify(tokens));
}

export async function saveOpenAIOAuthConnection(
  workspaceId: string,
  tokens: OpenAITokenSet,
): Promise<void> {
  const existing = await getAgentConfig(workspaceId);
  const encrypted = sealTokenSet(tokens);
  const record = await upsertAgentConfig(workspaceId, {
    provider: "openai",
    baseUrl: OPENAI_BASE_URL,
    encryptedApiKey:
      existing?.provider === "openai" ? existing.encryptedApiKey : null,
    keyIv: existing?.provider === "openai" ? existing.keyIv : null,
    keyTag: existing?.provider === "openai" ? existing.keyTag : null,
    encryptedOpenAITokens: encrypted.ciphertext,
    openAITokenIv: encrypted.iv,
    openAITokenTag: encrypted.tag,
    model:
      existing?.provider === "openai" ? existing.model : AGENT_MODELS.answer.id,
    reasoningEffort:
      existing?.provider === "openai"
        ? existing.reasoningEffort
        : AGENT_MODELS.answer.reasoningEffort,
    enabled: existing?.provider === "openai" && existing.enabled,
  });
  if (!record) throw new Error("Could not save the ChatGPT connection.");
}

export async function openAIAccessTokenForWorkspace(
  workspaceId: string,
  attempt = 0,
): Promise<string | undefined> {
  const config = await getAgentConfig(workspaceId);
  if (!config?.encryptedOpenAITokens) return undefined;
  const storedTokens = readTokenSet(config);
  if (!storedTokens) return undefined;
  if (storedTokens.expiresAt > Date.now() + REFRESH_BEFORE_EXPIRY_MS) {
    return storedTokens.accessToken;
  }

  try {
    const env = oauthConfig();
    const response = await tokenRequest(
      new URLSearchParams({
        grant_type: "refresh_token",
        client_id: storedTokens.clientId,
        refresh_token: storedTokens.refreshToken,
        resource: RESOURCE,
      }),
      env,
    );
    const updated: OpenAITokenSet = {
      ...storedTokens,
      accessToken: response.access_token,
      refreshToken: response.refresh_token ?? storedTokens.refreshToken,
      scopes:
        response.scope?.split(/\s+/).filter(Boolean) ?? storedTokens.scopes,
      expiresAt: Date.now() + response.expires_in * 1000,
    };
    const sealed = sealTokenSet(updated);
    const saved = await replaceOpenAITokensIfCurrent(
      workspaceId,
      config.encryptedOpenAITokens,
      {
        encryptedOpenAITokens: sealed.ciphertext,
        openAITokenIv: sealed.iv,
        openAITokenTag: sealed.tag,
      },
    );
    if (saved) return updated.accessToken;
  } catch (error) {
    const latest = await getAgentConfig(workspaceId);
    if (
      latest?.encryptedOpenAITokens &&
      latest.encryptedOpenAITokens !== config.encryptedOpenAITokens
    ) {
      const latestTokens = readTokenSet(latest);
      if (latestTokens && latestTokens.expiresAt > Date.now()) {
        return latestTokens.accessToken;
      }
    }
    throw error;
  }

  if (attempt < 1)
    return openAIAccessTokenForWorkspace(workspaceId, attempt + 1);
  throw new Error("ChatGPT credentials changed while refreshing; try again.");
}

export async function revokeOpenAIOAuthConnection(
  workspaceId: string,
): Promise<boolean> {
  const config = await getAgentConfig(workspaceId);
  const tokens = config ? readTokenSet(config) : null;
  if (!tokens || !config) return true;

  await clearOpenAITokens(workspaceId);
  try {
    const discovery = await openAIDiscovery();
    if (!discovery.revocation_endpoint) return false;
    const env = oauthConfig();
    const response = await fetch(discovery.revocation_endpoint, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
        ...clientAuthHeaders(env),
      },
      body: new URLSearchParams({
        token: tokens.refreshToken,
        token_type_hint: "refresh_token",
        client_id: tokens.clientId,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
