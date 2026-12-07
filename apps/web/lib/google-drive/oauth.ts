import "server-only";
import * as z from "zod";
import {
  googleCalendarOAuthConfigured,
  type GoogleCalendarOAuthTransaction,
} from "@/lib/google-calendar/oauth";
import { decryptSecret, encryptSecret } from "../crypto/secrets";
import { env } from "@/platform/config/env";

const AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const DRIVE_API = "https://www.googleapis.com/drive/v3";

/** The minimum read-only scope; no Drive write or profile scopes are requested. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
  expires_in: z.number().positive(),
});

const fileListSchema = z.object({
  files: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      mimeType: z.string(),
      size: z.coerce.number().int().nonnegative().optional(),
    }),
  ),
});

export type DriveTokenSet = {
  accessToken: string;
  refreshToken: string;
  scopes: string[];
  /** Epoch milliseconds. */
  expiresAt: number;
};

export type DriveFetch = typeof fetch;

const GOOGLE_DOCS_MIMES = [
  "application/vnd.google-apps.document",
  "application/vnd.google-apps.spreadsheet",
  "application/vnd.google-apps.presentation",
  "application/vnd.google-apps.drawing",
];

function config() {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET;
  const redirectUri = env.GOOGLE_OAUTH_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error("Google sign-in isn't configured on this deployment.");
  }
  return { clientId, clientSecret, redirectUri };
}

export function driveOAuthConfigured(): boolean {
  return googleCalendarOAuthConfigured();
}

export function driveAuthorizationUrl(
  transaction: GoogleCalendarOAuthTransaction,
): string {
  const { clientId, redirectUri } = config();
  if (
    transaction.purpose !== "drive" ||
    transaction.clientId !== clientId ||
    transaction.redirectUri !== redirectUri
  ) {
    throw new Error("Google Drive sign-in configuration changed; start again.");
  }
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    // Google omits the refresh token on reauthorization unless consent is
    // prompted again; that's also how we recover when a token lacks the scope.
    prompt: "consent",
    state: transaction.state,
  }).toString();
  return url.toString();
}

function basicAuth(clientId: string, clientSecret: string): string {
  const encode = (value: string) =>
    new URLSearchParams({ value }).toString().slice("value=".length);
  return `Basic ${Buffer.from(`${encode(clientId)}:${encode(clientSecret)}`).toString("base64")}`;
}

async function tokenRequest(
  body: URLSearchParams,
  fetchImpl: DriveFetch,
): Promise<z.infer<typeof tokenResponseSchema>> {
  const { clientId, clientSecret } = config();
  const response = await fetchImpl(TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      authorization: basicAuth(clientId, clientSecret),
    },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Google rejected the Drive token request.");
  const parsed = tokenResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success)
    throw new Error("Google returned invalid Drive token data.");
  return parsed.data;
}

export async function exchangeDriveCode(
  code: string,
  transaction: GoogleCalendarOAuthTransaction,
  fetchImpl: DriveFetch = fetch,
): Promise<DriveTokenSet> {
  const { clientId, redirectUri } = config();
  if (
    transaction.purpose !== "drive" ||
    transaction.clientId !== clientId ||
    transaction.redirectUri !== redirectUri
  ) {
    throw new Error("Google returned a different client or callback.");
  }
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
    }),
    fetchImpl,
  );
  const scopes = (tokens.scope ?? "").split(/\s+/).filter(Boolean);
  if (!scopes.includes(DRIVE_SCOPE)) {
    throw new Error("Google did not grant read-only Drive access.");
  }
  return {
    accessToken: tokens.access_token,
    // With prompt=consent Google returns a refresh token on every grant.
    refreshToken: tokens.refresh_token ?? "",
    scopes,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export async function refreshDriveToken(
  stored: DriveTokenSet,
  fetchImpl: DriveFetch = fetch,
): Promise<DriveTokenSet> {
  const { clientId } = config();
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: stored.refreshToken,
      client_id: clientId,
    }),
    fetchImpl,
  );
  const scopes = tokens.scope
    ? tokens.scope.split(/\s+/).filter(Boolean)
    : stored.scopes;
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? stored.refreshToken,
    scopes,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export function encryptDriveTokens(tokens: DriveTokenSet): {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
} {
  const encrypted = encryptSecret(JSON.stringify(tokens));
  return {
    encryptedTokens: encrypted.ciphertext,
    tokenIv: encrypted.iv,
    tokenTag: encrypted.tag,
  };
}

export function decryptDriveTokens(record: {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
}): DriveTokenSet {
  const parsed = z
    .object({
      accessToken: z.string(),
      refreshToken: z.string(),
      scopes: z.array(z.string()),
      expiresAt: z.number(),
    })
    .parse(
      JSON.parse(
        decryptSecret(record.encryptedTokens, record.tokenIv, record.tokenTag),
      ),
    );
  return parsed;
}

async function authorizedFetch(
  url: string,
  accessToken: string,
  fetchImpl: DriveFetch,
): Promise<Response> {
  return fetchImpl(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });
}

export async function listDriveFiles(
  accessToken: string,
  fetchImpl: DriveFetch = fetch,
): Promise<{ id: string; name: string; mime: string; size: number }[]> {
  const query = new URLSearchParams({
    pageSize: "100",
    fields: "files(id,name,mimeType,size)",
    q: "trashed = false",
    orderBy: "modifiedTime desc",
  });
  const response = await authorizedFetch(
    `${DRIVE_API}/files?${query.toString()}`,
    accessToken,
    fetchImpl,
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const explanation = detail.slice(0, 300);
    console.error(`Drive list failed (${response.status}):`, explanation);
    throw new Error(
      response.status === 403 &&
        /API has not been used|is disabled/i.test(explanation)
        ? "Google Drive API is not enabled for this Google Cloud project."
        : "Google Drive couldn't list files.",
    );
  }
  const parsed = fileListSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success)
    throw new Error("Google Drive returned invalid file data.");
  return parsed.data.files
    .filter((file) => !GOOGLE_DOCS_MIMES.includes(file.mimeType))
    .map((file) => ({
      id: file.id,
      name: file.name.slice(0, 255),
      mime: file.mimeType,
      size: file.size ?? 0,
    }));
}

export async function downloadDriveFile(
  fileId: string,
  accessToken: string,
  fetchImpl: DriveFetch = fetch,
): Promise<Uint8Array> {
  const response = await fetchImpl(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) throw new Error("That Drive file couldn't be downloaded.");
  return new Uint8Array(await response.arrayBuffer());
}

export async function revokeDriveToken(
  refreshToken: string,
  fetchImpl: DriveFetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(REVOKE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
