import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

/**
 * The workspace's Google Calendar connection as stored, including the
 * encrypted OAuth token material. Server-side only: never return this record
 * through an API projection.
 */
export type CalendarConnectionRecord = {
  calendarId: string;
  calendarSummary: string | null;
  calendarTimezone: string | null;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: string | null;
  connectedAt: string;
};

/** What the dashboard may show: no credential material. */
export type CalendarConnectionMeta = Pick<
  CalendarConnectionRecord,
  "calendarId" | "calendarSummary" | "calendarTimezone" | "connectedAt"
> & { bookingId: string };

export type CalendarConnectionSave = {
  calendarId: string;
  calendarSummary: string | null;
  calendarTimezone: string | null;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: Temporal.Instant | null;
};

const credentialFields = [
  "calendarId",
  "calendarSummary",
  "calendarTimezone",
  "encryptedTokens",
  "tokenIv",
  "tokenTag",
  "tokenExpiresAt",
  "connectedAt",
] as const;

const metaFields = [
  "id",
  "calendarId",
  "calendarSummary",
  "calendarTimezone",
  "connectedAt",
] as const;

type Row = {
  calendarId: string;
  calendarSummary: string | null;
  calendarTimezone: string | null;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: { toString(): string } | null;
  connectedAt: { toString(): string };
};

function toRecord(row: Row): CalendarConnectionRecord {
  return {
    calendarId: row.calendarId,
    calendarSummary: row.calendarSummary,
    calendarTimezone: row.calendarTimezone,
    encryptedTokens: row.encryptedTokens,
    tokenIv: row.tokenIv,
    tokenTag: row.tokenTag,
    tokenExpiresAt: row.tokenExpiresAt ? row.tokenExpiresAt.toString() : null,
    connectedAt: row.connectedAt.toString(),
  };
}

/** The full record with encrypted tokens, or `null` when not connected. */
export async function getCalendarConnection(
  workspaceId: string,
): Promise<CalendarConnectionRecord | null> {
  const row = await getDb()
    .orm.public.CalendarConnection.select(...credentialFields)
    .where({ workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/** Safe to show: connection metadata without any credential material. */
export async function getCalendarConnectionMeta(
  workspaceId: string,
): Promise<CalendarConnectionMeta | null> {
  const row = await getDb()
    .orm.public.CalendarConnection.select(...metaFields)
    .where({ workspaceId })
    .first();
  return row
    ? {
        bookingId: row.id,
        calendarId: row.calendarId,
        calendarSummary: row.calendarSummary,
        calendarTimezone: row.calendarTimezone,
        connectedAt: row.connectedAt.toString(),
      }
    : null;
}

/** Resolves the public calendar id to its workspace without exposing tokens. */
export async function getWorkspaceIdForCalendarId(
  calendarId: string,
): Promise<string | null> {
  const row = await getDb()
    .orm.public.CalendarConnection.select("workspaceId")
    .where({ id: calendarId })
    .first();
  return row?.workspaceId ?? null;
}

/**
 * Saves a connection, replacing any previous one. Reconnects overwrite the
 * old tokens; the caller decides whether a missing refresh token from Google
 * means keeping the previous one (Task 2).
 */
export async function upsertCalendarConnection(
  workspaceId: string,
  connection: CalendarConnectionSave,
): Promise<CalendarConnectionRecord> {
  const payload = {
    calendarId: connection.calendarId,
    calendarSummary: connection.calendarSummary,
    calendarTimezone: connection.calendarTimezone,
    encryptedTokens: connection.encryptedTokens,
    tokenIv: connection.tokenIv,
    tokenTag: connection.tokenTag,
    tokenExpiresAt: connection.tokenExpiresAt,
  };
  const existing = await getCalendarConnection(workspaceId);
  if (existing) {
    const row = await getDb()
      .orm.public.CalendarConnection.select(...credentialFields)
      .where({ workspaceId })
      .update(payload);
    return toRecord(row as Row);
  }
  try {
    const row = await getDb()
      .orm.public.CalendarConnection.select(...credentialFields)
      .create({ workspaceId, ...payload });
    return toRecord(row as Row);
  } catch (error) {
    if (!isUniqueViolation(error, "calendar_connections_workspace_id_key"))
      throw error;
    const row = await getDb()
      .orm.public.CalendarConnection.select(...credentialFields)
      .where({ workspaceId })
      .update(payload);
    return toRecord(row as Row);
  }
}

/**
 * Replaces the encrypted token bundle only while the stored bundle is still
 * exactly `expectedEncryptedTokens`; the caller read it from this function's
 * sibling getters. Never creates a row: a lost race (disconnect or reconnect)
 * leaves the connection as the concurrent operation made it. Returns the
 * updated record, or `null` when the connection changed or is gone.
 */
export async function replaceCalendarTokensIfCurrent(
  workspaceId: string,
  expectedEncryptedTokens: string,
  tokens: {
    encryptedTokens: string;
    tokenIv: string;
    tokenTag: string;
    tokenExpiresAt: Temporal.Instant;
  },
): Promise<CalendarConnectionRecord | null> {
  const row = await getDb()
    .orm.public.CalendarConnection.select(...credentialFields)
    .where({ workspaceId, encryptedTokens: expectedEncryptedTokens })
    .update({
      encryptedTokens: tokens.encryptedTokens,
      tokenIv: tokens.tokenIv,
      tokenTag: tokens.tokenTag,
      tokenExpiresAt: tokens.tokenExpiresAt,
    });
  return row ? toRecord(row as Row) : null;
}

/** Removes the connection. `false` when the workspace wasn't connected. */
export async function clearCalendarConnection(
  workspaceId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.CalendarConnection.select("id")
    .where({ workspaceId })
    .delete();
  return row !== null;
}
