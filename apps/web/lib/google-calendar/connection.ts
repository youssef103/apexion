import "server-only";
import {
  clearCalendarConnection,
  getCalendarConnection,
  getCalendarConnectionMeta,
  replaceCalendarTokensIfCurrent,
  upsertCalendarConnection,
  type CalendarConnectionMeta,
} from "@systemcraft/db";
import {
  googleCalendarOAuthConfigured,
  mergeFreshTokens,
  refreshGoogleCalendarTokens,
  revokeGoogleCalendarToken,
  type FreshGoogleCalendarTokens,
  type GoogleCalendarTokenSet,
} from "./oauth.ts";
import {
  acquireGoogleCalendarAccessToken,
  readStoredTokenSet,
  sealTokenBundle,
} from "./tokens.ts";

/**
 * Booking always writes to the visitor-facing primary calendar; it is the one
 * calendar every Google account has, addressable by the `primary` alias.
 */
export const GOOGLE_CALENDAR_ID = "primary";

export { GoogleCalendarConnectionInvalidError } from "./tokens.ts";

/**
 * Saves a connected Google account, replacing any previous connection. Google
 * may omit a refresh token on reauthorization; the previously stored one is
 * kept only when the verified subject proves it is the same Google account.
 */
export async function saveGoogleCalendarConnection(
  workspaceId: string,
  fresh: FreshGoogleCalendarTokens,
): Promise<void> {
  const existing = await getCalendarConnection(workspaceId);
  let previous: GoogleCalendarTokenSet | null = null;
  if (existing) {
    try {
      previous = readStoredTokenSet(existing);
    } catch {
      // Corrupt old credentials can't be kept for the refresh-token merge.
      previous = null;
    }
  }
  const merged = mergeFreshTokens(previous, fresh);
  if (!merged) {
    throw new Error(
      "Google didn't grant offline access; connect Google Calendar again.",
    );
  }
  await upsertCalendarConnection(workspaceId, {
    calendarId: GOOGLE_CALENDAR_ID,
    calendarSummary: null,
    calendarTimezone: null,
    ...sealTokenBundle(merged),
  });
}

/**
 * A usable access token, compare-and-swapping rotated tokens into storage
 * when the stored one is near expiry. Throws
 * `GoogleCalendarConnectionInvalidError` when the connection must be
 * reconnected (also after a disconnect won a refresh race); other errors are
 * transient and safe to retry.
 */
export function googleCalendarAccessTokenForWorkspace(
  workspaceId: string,
): Promise<string> {
  return acquireGoogleCalendarAccessToken(workspaceId, {
    load: () => getCalendarConnection(workspaceId),
    replaceIfCurrent: async (expectedEncryptedTokens, bundle) =>
      (await replaceCalendarTokensIfCurrent(
        workspaceId,
        expectedEncryptedTokens,
        bundle,
      )) !== null,
    refreshTokens: (stored) => refreshGoogleCalendarTokens(stored),
  });
}

/**
 * Removes the connection and best-effort revokes Google's refresh token.
 * Local credentials are always gone when this resolves.
 */
export async function disconnectGoogleCalendar(
  workspaceId: string,
): Promise<{ ok: boolean; revoked: boolean }> {
  const record = await getCalendarConnection(workspaceId);
  let refreshToken: string | null = null;
  if (record) {
    try {
      refreshToken = readStoredTokenSet(record).refreshToken;
    } catch {
      refreshToken = null;
    }
  }
  const cleared = await clearCalendarConnection(workspaceId);
  return {
    ok: cleared || record === null,
    revoked: refreshToken
      ? await revokeGoogleCalendarToken(refreshToken)
      : false,
  };
}

export type GoogleCalendarConnectionStatus = {
  oauthConfigured: boolean;
  connection: CalendarConnectionMeta | null;
};

/** Connection state without any credential material. */
export async function googleCalendarConnectionStatus(
  workspaceId: string,
): Promise<GoogleCalendarConnectionStatus> {
  const connection = await getCalendarConnectionMeta(workspaceId);
  return { oauthConfigured: googleCalendarOAuthConfigured(), connection };
}
