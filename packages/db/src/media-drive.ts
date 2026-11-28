import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

/** Full record with encrypted tokens; never project it through an API. */
export type MediaDriveConnectionRecord = {
  workspaceId: string;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  scopes: string[];
  accountEmail: string | null;
  tokenExpiresAt: string | null;
  needsReconsent: boolean;
  connectedAt: string;
};

export type MediaDriveConnectionSave = {
  workspaceId: string;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  scopes: string[];
  accountEmail: string | null;
  tokenExpiresAt: Temporal.Instant | null;
};

const fields = [
  "workspaceId",
  "encryptedTokens",
  "tokenIv",
  "tokenTag",
  "scopes",
  "accountEmail",
  "tokenExpiresAt",
  "needsReconsent",
  "connectedAt",
] as const;

type Row = {
  workspaceId: string;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  scopes: readonly string[];
  accountEmail: string | null;
  tokenExpiresAt: { toString(): string } | null;
  needsReconsent: boolean;
  connectedAt: { toString(): string };
};

function toRecord(row: Row): MediaDriveConnectionRecord {
  return {
    workspaceId: row.workspaceId,
    encryptedTokens: row.encryptedTokens,
    tokenIv: row.tokenIv,
    tokenTag: row.tokenTag,
    scopes: [...row.scopes],
    accountEmail: row.accountEmail,
    tokenExpiresAt: row.tokenExpiresAt ? row.tokenExpiresAt.toString() : null,
    needsReconsent: row.needsReconsent,
    connectedAt: row.connectedAt.toString(),
  };
}

export async function getMediaDriveConnection(
  workspaceId: string,
): Promise<MediaDriveConnectionRecord | null> {
  const row = await getDb()
    .orm.public.MediaDriveConnection.select(...fields)
    .where({ workspaceId })
    .first();
  return row ? toRecord(row as Row) : null;
}

export async function saveMediaDriveConnection(
  input: MediaDriveConnectionSave,
): Promise<MediaDriveConnectionRecord> {
  const existing = await getMediaDriveConnection(input.workspaceId);
  if (existing) {
    const row = await getDb()
      .orm.public.MediaDriveConnection.select(...fields)
      .where({ workspaceId: input.workspaceId })
      .update({
        encryptedTokens: input.encryptedTokens,
        tokenIv: input.tokenIv,
        tokenTag: input.tokenTag,
        scopes: input.scopes,
        accountEmail: input.accountEmail,
        tokenExpiresAt: input.tokenExpiresAt,
        needsReconsent: false,
      });
    if (!row) throw new Error("The Drive connection vanished during save.");
    return toRecord(row as Row);
  }
  try {
    const row = await getDb()
      .orm.public.MediaDriveConnection.select(...fields)
      .create({
        workspaceId: input.workspaceId,
        encryptedTokens: input.encryptedTokens,
        tokenIv: input.tokenIv,
        tokenTag: input.tokenTag,
        scopes: input.scopes,
        accountEmail: input.accountEmail,
        tokenExpiresAt: input.tokenExpiresAt,
      });
    return toRecord(row as Row);
  } catch (error) {
    if (!isUniqueViolation(error, "media_drive_connections_workspace_id_key")) {
      throw error;
    }
    const row = await getMediaDriveConnection(input.workspaceId);
    if (!row) throw new Error("The Drive connection vanished during save.");
    return row;
  }
}

/** Rotated tokens are written only while the stored ciphertext is unchanged. */
export async function replaceMediaDriveTokensIfCurrent(input: {
  workspaceId: string;
  expectedCiphertext: string;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  tokenExpiresAt: Temporal.Instant;
}): Promise<boolean> {
  const row = await getDb()
    .orm.public.MediaDriveConnection.select("workspaceId")
    .where({
      workspaceId: input.workspaceId,
      encryptedTokens: input.expectedCiphertext,
    })
    .update({
      encryptedTokens: input.encryptedTokens,
      tokenIv: input.tokenIv,
      tokenTag: input.tokenTag,
      tokenExpiresAt: input.tokenExpiresAt,
    });
  return Boolean(row);
}

export async function setMediaDriveReconsent(
  workspaceId: string,
  needsReconsent: boolean,
): Promise<void> {
  await getDb()
    .orm.public.MediaDriveConnection.select("workspaceId")
    .where({ workspaceId })
    .update({ needsReconsent });
}

export async function clearMediaDriveConnection(
  workspaceId: string,
): Promise<void> {
  await getDb()
    .orm.public.MediaDriveConnection.select("workspaceId")
    .where({ workspaceId })
    .delete();
}
