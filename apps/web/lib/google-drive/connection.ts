import "server-only";
import {
  getMediaDriveConnection,
  replaceMediaDriveTokensIfCurrent,
  setMediaDriveReconsent,
} from "@systemcraft/db";
import { Temporal } from "temporal-polyfill";
import {
  decryptDriveTokens,
  encryptDriveTokens,
  refreshDriveToken,
} from "./oauth";

const REFRESH_MARGIN_MS = 60_000;

/** A usable access token, or null when the owner must reconnect. */
export async function getDriveAccessToken(
  workspaceId: string,
): Promise<{ accessToken: string; needsReconsent: boolean } | null> {
  const record = await getMediaDriveConnection(workspaceId);
  if (!record) return null;
  let tokens;
  try {
    tokens = decryptDriveTokens(record);
  } catch {
    await setMediaDriveReconsent(workspaceId, true);
    return null;
  }
  if (!tokens.refreshToken) {
    await setMediaDriveReconsent(workspaceId, true);
    return null;
  }
  if (tokens.expiresAt > Date.now() + REFRESH_MARGIN_MS) {
    return { accessToken: tokens.accessToken, needsReconsent: false };
  }
  try {
    const fresh = await refreshDriveToken(tokens);
    const encrypted = encryptDriveTokens(fresh);
    const written = await replaceMediaDriveTokensIfCurrent({
      workspaceId,
      expectedCiphertext: record.encryptedTokens,
      ...encrypted,
      tokenExpiresAt: Temporal.Instant.fromEpochMilliseconds(fresh.expiresAt),
    });
    // A disconnect or reconnect won the race: use the stored token if valid,
    // otherwise let the next call read the new connection.
    if (!written) {
      const current = await getMediaDriveConnection(workspaceId);
      if (!current) return null;
      const currentTokens = decryptDriveTokens(current);
      return {
        accessToken: currentTokens.accessToken,
        needsReconsent: current.needsReconsent,
      };
    }
    return { accessToken: fresh.accessToken, needsReconsent: false };
  } catch {
    await setMediaDriveReconsent(workspaceId, true);
    return null;
  }
}
