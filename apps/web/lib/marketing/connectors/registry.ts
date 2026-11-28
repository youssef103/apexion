import "server-only";
import { getConnectorCredentialTokens } from "@systemcraft/db";
import { decryptSecret } from "@/lib/crypto/secrets";
import { asRecord, type ConnectorAuth } from "./types";

export const CREDENTIAL_KIND = {
  social: "social",
  email: "email",
  ads: "ads",
} as const;

/**
 * The only place token material is read. Tokens are encrypted at rest and
 * never exposed through an oRPC procedure; an unreadable bundle means the
 * provider is treated as disconnected and the registry falls back to a fake.
 */
export async function resolveConnectorAuth(
  workspaceId: string,
  provider: string,
  kind: string,
): Promise<ConnectorAuth | null> {
  const stored = await getConnectorCredentialTokens(
    workspaceId,
    provider,
    kind,
  );
  if (!stored) return null;

  let tokens: Record<string, unknown>;
  try {
    tokens = asRecord(
      JSON.parse(
        decryptSecret(stored.encryptedTokens, stored.tokenIv, stored.tokenTag),
      ) as unknown,
    );
  } catch {
    return null;
  }

  const accessToken = tokens["accessToken"];
  if (typeof accessToken !== "string" || accessToken.length === 0) return null;

  const auth: ConnectorAuth = { accessToken };
  const refreshToken = tokens["refreshToken"];
  const accountId = tokens["accountId"];
  const listId = tokens["listId"];
  const siteId = tokens["siteId"];
  if (typeof refreshToken === "string") auth.refreshToken = refreshToken;
  if (typeof accountId === "string") auth.accountId = accountId;
  if (typeof listId === "string") auth.listId = listId;
  if (typeof siteId === "string") auth.siteId = siteId;
  return auth;
}
