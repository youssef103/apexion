import "server-only";
import {
  getProviderConnection,
  markProviderConnectionNeedsReconnect,
  replaceProviderCredentialsIfCurrent,
  type ProviderConnectionRecord,
} from "@systemcraft/db";
import {
  microsoftCredentialsSchema,
  openCredentials,
  ProviderCredentialsInvalidError,
  sealCredentials,
} from "./credentials";
import {
  MicrosoftReconnectError,
  refreshMicrosoftTokens,
} from "../microsoft-calendar/oauth";

const REFRESH_BEFORE_MS = 60_000;

/** A connection that can't be used until the owner connects it again. */
export async function requireConnection(
  workspaceId: string,
  connectionId: string,
): Promise<ProviderConnectionRecord> {
  const record = await getProviderConnection(workspaceId, connectionId);
  if (!record || record.needsReconnect)
    throw new ProviderCredentialsInvalidError();
  return record;
}

/**
 * A usable Microsoft access token. A rotated token pair is stored with a
 * compare-and-swap, so a refresh that raced a reconnect or disconnect never
 * overwrites newer credentials.
 */
export async function microsoftAccessToken(
  workspaceId: string,
  connectionId: string,
): Promise<string> {
  const record = await requireConnection(workspaceId, connectionId);
  const credentials = openCredentials(record, microsoftCredentialsSchema);
  if (credentials.expiresAt - Date.now() > REFRESH_BEFORE_MS) {
    return credentials.accessToken;
  }
  try {
    const fresh = await refreshMicrosoftTokens(credentials.refreshToken);
    const swapped = await replaceProviderCredentialsIfCurrent(
      workspaceId,
      connectionId,
      record.encryptedCredentials,
      sealCredentials(fresh),
    );
    if (swapped) return fresh.accessToken;
    // Someone else refreshed or reconnected first: use what is stored now.
    const latest = await requireConnection(workspaceId, connectionId);
    return openCredentials(latest, microsoftCredentialsSchema).accessToken;
  } catch (error) {
    if (error instanceof MicrosoftReconnectError) {
      await markProviderConnectionNeedsReconnect(workspaceId, connectionId);
      throw new ProviderCredentialsInvalidError();
    }
    throw error;
  }
}
