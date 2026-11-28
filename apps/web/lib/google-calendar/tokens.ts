import "server-only";
import * as z from "zod";
import { Temporal } from "temporal-polyfill";
import { decryptSecret, encryptSecret } from "../crypto/secrets.ts";
import type { GoogleCalendarTokenSet } from "./oauth.ts";

const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000;

/** The stored credentials are unreadable; the workspace must reconnect. */
export class GoogleCalendarConnectionInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleCalendarConnectionInvalidError";
  }
}

/** The connection changed mid-operation; safe to retry. */
export class GoogleCalendarConnectionChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleCalendarConnectionChangedError";
  }
}

/** The connection fields token handling needs; never exposes credentials. */
export type StoredConnectionRecord = {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
};

const tokenBundleSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  scopes: z.array(z.string().min(1)).min(1),
  subject: z.string().min(1),
  expiresAt: z.number().int().positive(),
});

export function readStoredTokenSet(
  record: StoredConnectionRecord,
): GoogleCalendarTokenSet {
  try {
    return tokenBundleSchema.parse(
      JSON.parse(
        decryptSecret(record.encryptedTokens, record.tokenIv, record.tokenTag),
      ),
    );
  } catch {
    throw new GoogleCalendarConnectionInvalidError(
      "The saved Google Calendar connection is invalid; connect it again.",
    );
  }
}

export function sealTokenBundle(tokens: GoogleCalendarTokenSet): {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: Temporal.Instant;
} {
  const encrypted = encryptSecret(JSON.stringify(tokens));
  return {
    encryptedTokens: encrypted.ciphertext,
    tokenIv: encrypted.iv,
    tokenTag: encrypted.tag,
    tokenExpiresAt: Temporal.Instant.fromEpochMilliseconds(tokens.expiresAt),
  };
}

export type PersistedTokenBundle = {
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: Temporal.Instant;
};

/**
 * The injectable persistence seam for token acquisition. `replaceIfCurrent`
 * is a compare-and-swap against the exact encrypted bundle that was read; it
 * must never create a row.
 */
export type ConnectionTokenStore = {
  load: () => Promise<StoredConnectionRecord | null>;
  replaceIfCurrent: (
    expectedEncryptedTokens: string,
    bundle: PersistedTokenBundle,
  ) => Promise<boolean>;
  refreshTokens: (
    stored: GoogleCalendarTokenSet,
  ) => Promise<GoogleCalendarTokenSet>;
};

/**
 * A usable access token for the workspace's connection. Refreshes (and
 * compare-and-swaps the rotated tokens in) only when the stored token is near
 * expiry. Throws `GoogleCalendarConnectionInvalidError` when the connection
 * must be reconnected (missing, corrupt, or revoked refresh token);
 * `GoogleCalendarConnectionChangedError` when the connection changed
 * underneath a refresh and retrying is the safe next step. A CAS loss never
 * recreates a connection and never overwrites a reconnected one.
 */
export async function acquireGoogleCalendarAccessToken(
  workspaceId: string,
  store: ConnectionTokenStore,
): Promise<string> {
  // Two attempts: the second reads the connection that won the race.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const record = await store.load();
    if (!record) {
      throw new GoogleCalendarConnectionInvalidError(
        "Google Calendar isn't connected.",
      );
    }
    const stored = readStoredTokenSet(record);
    if (stored.expiresAt > Date.now() + REFRESH_BEFORE_EXPIRY_MS) {
      return stored.accessToken;
    }
    let updated: GoogleCalendarTokenSet;
    try {
      updated = await store.refreshTokens(stored);
    } catch (error) {
      if (error instanceof Error && error.message.includes("invalid_grant")) {
        throw new GoogleCalendarConnectionInvalidError(
          "Google Calendar needs to be connected again.",
        );
      }
      throw error;
    }
    if (
      await store.replaceIfCurrent(
        record.encryptedTokens,
        sealTokenBundle(updated),
      )
    ) {
      return updated.accessToken;
    }
  }
  throw new GoogleCalendarConnectionChangedError(
    "Google Calendar connection changed; try again.",
  );
}
