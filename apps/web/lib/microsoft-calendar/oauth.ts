import "server-only";
import crypto from "node:crypto";
import * as z from "zod";
import { env } from "@/platform/config/env";
import { decryptSecret, encryptSecret } from "../crypto/secrets.ts";

const AUTHORIZE =
  "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
const TOKEN = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const SCOPES = ["offline_access", "Calendars.ReadWrite", "User.Read"] as const;
const LIFETIME_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 15_000;

const configSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  redirectUri: z.url(),
});

const transactionSchema = z.object({
  state: z.string().min(1),
  verifier: z.string().min(43),
  redirectUri: z.url(),
  ownerId: z.string().min(1),
  workspaceId: z.uuid(),
  expiresAt: z.number().int().positive(),
});
export type MicrosoftCalendarTransaction = z.infer<typeof transactionSchema>;

export type MicrosoftTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
};

/** Microsoft no longer accepts the saved refresh token; sign in again. */
export class MicrosoftReconnectError extends Error {
  constructor() {
    super("The Microsoft connection expired; connect it again.");
    this.name = "MicrosoftReconnectError";
  }
}

function config() {
  const parsed = configSchema.safeParse({
    clientId: env.MICROSOFT_OAUTH_CLIENT_ID,
    clientSecret: env.MICROSOFT_OAUTH_CLIENT_SECRET,
    redirectUri: env.MICROSOFT_OAUTH_REDIRECT_URI,
  });
  if (!parsed.success) {
    throw new Error(
      "Microsoft sign-in needs MICROSOFT_OAUTH_CLIENT_ID, MICROSOFT_OAUTH_CLIENT_SECRET and MICROSOFT_OAUTH_REDIRECT_URI.",
    );
  }
  const redirect = new URL(parsed.data.redirectUri);
  if (
    redirect.pathname !== "/auth/microsoft-calendar/callback" ||
    (process.env["NODE_ENV"] === "production" && redirect.protocol !== "https:")
  ) {
    throw new Error(
      "MICROSOFT_OAUTH_REDIRECT_URI must be the app's /auth/microsoft-calendar/callback address over https.",
    );
  }
  return parsed.data;
}

export function microsoftCalendarOAuthConfigured(): boolean {
  try {
    config();
    return true;
  } catch {
    return false;
  }
}

export function createMicrosoftTransaction(input: {
  ownerId: string;
  workspaceId: string;
}): MicrosoftCalendarTransaction {
  return {
    state: crypto.randomBytes(32).toString("base64url"),
    verifier: crypto.randomBytes(48).toString("base64url"),
    redirectUri: config().redirectUri,
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    expiresAt: Date.now() + LIFETIME_MS,
  };
}

export function microsoftAuthorizationUrl(
  transaction: MicrosoftCalendarTransaction,
): string {
  const url = new URL(AUTHORIZE);
  url.searchParams.set("client_id", config().clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", transaction.redirectUri);
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("state", transaction.state);
  url.searchParams.set(
    "code_challenge",
    crypto
      .createHash("sha256")
      .update(transaction.verifier)
      .digest("base64url"),
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/** The cookie value that carries the transaction; only this server can read it. */
export function sealMicrosoftTransaction(
  transaction: MicrosoftCalendarTransaction,
): string {
  const sealed = encryptSecret(JSON.stringify(transaction));
  return Buffer.from(JSON.stringify(sealed)).toString("base64url");
}

export function openMicrosoftTransaction(
  cookie: string,
  now = Date.now(),
): MicrosoftCalendarTransaction | null {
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
  body: Record<string, string>,
  doFetch: typeof fetch,
): Promise<z.infer<typeof tokenSchema>> {
  const { clientId, clientSecret } = config();
  const response = await doFetch(TOKEN, {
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
    const error = await response.json().catch(() => null);
    if (
      error &&
      typeof error === "object" &&
      "error" in error &&
      error.error === "invalid_grant"
    ) {
      throw new MicrosoftReconnectError();
    }
    throw new Error("Microsoft sign-in failed.");
  }
  return tokenSchema.parse(await response.json());
}

function toTokens(
  response: z.infer<typeof tokenSchema>,
  fallbackRefresh: string | null,
  now: number,
): MicrosoftTokens {
  const refreshToken = response.refresh_token ?? fallbackRefresh;
  if (!refreshToken) throw new Error("Microsoft didn't grant offline access.");
  const scopes = (response.scope ?? SCOPES.join(" "))
    .split(" ")
    .filter(Boolean);
  return {
    accessToken: response.access_token,
    refreshToken,
    expiresAt: now + response.expires_in * 1000,
    scopes,
  };
}

export async function exchangeMicrosoftCode(
  code: string,
  transaction: MicrosoftCalendarTransaction,
  doFetch: typeof fetch = fetch,
  now = Date.now(),
): Promise<MicrosoftTokens> {
  const response = await tokenRequest(
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: transaction.redirectUri,
      code_verifier: transaction.verifier,
      scope: SCOPES.join(" "),
    },
    doFetch,
  );
  const tokens = toTokens(response, null, now);
  if (
    !tokens.scopes.some((scope) =>
      scope.toLowerCase().endsWith("calendars.readwrite"),
    )
  ) {
    throw new Error("Microsoft didn't grant calendar access.");
  }
  return tokens;
}

export async function refreshMicrosoftTokens(
  refreshToken: string,
  doFetch: typeof fetch = fetch,
  now = Date.now(),
): Promise<MicrosoftTokens> {
  return toTokens(
    await tokenRequest(
      {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: SCOPES.join(" "),
      },
      doFetch,
    ),
    refreshToken,
    now,
  );
}
