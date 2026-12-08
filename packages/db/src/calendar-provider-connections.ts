import { getDb } from "./client";
import { isUniqueViolation } from "./errors";
import type { WorkspaceCalendarProviderValue } from "./workspace-calendars";

/** Providers that keep their account in this table (Google has its own). */
export type ProviderConnectionProvider = Exclude<
  WorkspaceCalendarProviderValue,
  "google"
>;

/** What the dashboard may show: no credential material. */
export type ProviderConnectionMeta = {
  id: string;
  provider: ProviderConnectionProvider;
  label: string;
  needsReconnect: boolean;
  connectedAt: string;
};

/** The stored record including encrypted credentials. Server-side only. */
export type ProviderConnectionRecord = ProviderConnectionMeta & {
  accountKey: string;
  encryptedCredentials: string;
  credentialsIv: string;
  credentialsTag: string;
};

export type ProviderConnectionSave = {
  provider: ProviderConnectionProvider;
  accountKey: string;
  label: string;
  encryptedCredentials: string;
  credentialsIv: string;
  credentialsTag: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const metaFields = [
  "id",
  "provider",
  "label",
  "needsReconnect",
  "connectedAt",
] as const;

const recordFields = [
  ...metaFields,
  "accountKey",
  "encryptedCredentials",
  "credentialsIv",
  "credentialsTag",
] as const;

type MetaRow = {
  id: string;
  provider: string;
  label: string;
  needsReconnect: boolean;
  connectedAt: { toString(): string };
};

function toMeta(row: MetaRow): ProviderConnectionMeta {
  return {
    id: row.id,
    provider: row.provider as ProviderConnectionProvider,
    label: row.label,
    needsReconnect: row.needsReconnect,
    connectedAt: row.connectedAt.toString(),
  };
}

function toRecord(
  row: MetaRow & {
    accountKey: string;
    encryptedCredentials: string;
    credentialsIv: string;
    credentialsTag: string;
  },
): ProviderConnectionRecord {
  return {
    ...toMeta(row),
    accountKey: row.accountKey,
    encryptedCredentials: row.encryptedCredentials,
    credentialsIv: row.credentialsIv,
    credentialsTag: row.credentialsTag,
  };
}

export async function listProviderConnections(
  workspaceId: string,
): Promise<ProviderConnectionMeta[]> {
  const rows = await getDb()
    .orm.public.CalendarProviderConnection.select(...metaFields)
    .where({ workspaceId })
    .orderBy([(c) => c.connectedAt.asc(), (c) => c.id.asc()])
    .all();
  return rows.map(toMeta);
}

/** The full record with encrypted credentials; `null` outside the workspace. */
export async function getProviderConnection(
  workspaceId: string,
  connectionId: string,
): Promise<ProviderConnectionRecord | null> {
  if (!UUID_PATTERN.test(connectionId)) return null;
  const row = await getDb()
    .orm.public.CalendarProviderConnection.select(...recordFields)
    .where({ id: connectionId, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/**
 * Saves an account or link. Connecting the same account again replaces its
 * credentials and clears the reconnect flag instead of adding a second row.
 */
export async function upsertProviderConnection(
  workspaceId: string,
  save: ProviderConnectionSave,
): Promise<ProviderConnectionRecord> {
  const db = getDb();
  const payload = {
    label: save.label,
    encryptedCredentials: save.encryptedCredentials,
    credentialsIv: save.credentialsIv,
    credentialsTag: save.credentialsTag,
    needsReconnect: false,
  };
  const where = {
    workspaceId,
    provider: save.provider,
    accountKey: save.accountKey,
  };
  const update = async () => {
    const row = await db.orm.public.CalendarProviderConnection.select(
      ...recordFields,
    )
      .where(where)
      .update(payload);
    return row ? toRecord(row) : null;
  };
  const existing = await db.orm.public.CalendarProviderConnection.select("id")
    .where(where)
    .first();
  if (existing) {
    const updated = await update();
    if (updated) return updated;
  }
  try {
    return toRecord(
      await db.orm.public.CalendarProviderConnection.select(
        ...recordFields,
      ).create({ ...where, ...payload }),
    );
  } catch (error) {
    if (
      !isUniqueViolation(
        error,
        "calendar_provider_connections_workspace_id_provider_account_key",
      )
    ) {
      throw error;
    }
    const updated = await update();
    if (!updated) throw error;
    return updated;
  }
}

/**
 * Replaces the credentials only while they are still exactly
 * `expectedEncrypted`, so a refresh that lost a race to a reconnect or a
 * disconnect never overwrites newer state. Returns whether it applied.
 */
export async function replaceProviderCredentialsIfCurrent(
  workspaceId: string,
  connectionId: string,
  expectedEncrypted: string,
  next: {
    encryptedCredentials: string;
    credentialsIv: string;
    credentialsTag: string;
  },
): Promise<boolean> {
  if (!UUID_PATTERN.test(connectionId)) return false;
  const row = await getDb()
    .orm.public.CalendarProviderConnection.select("id")
    .where({
      id: connectionId,
      workspaceId,
      encryptedCredentials: expectedEncrypted,
    })
    .update({ ...next, needsReconnect: false });
  return row !== null;
}

/** Flags a connection whose credentials the provider rejected. */
export async function markProviderConnectionNeedsReconnect(
  workspaceId: string,
  connectionId: string,
): Promise<void> {
  if (!UUID_PATTERN.test(connectionId)) return;
  await getDb()
    .orm.public.CalendarProviderConnection.select("id")
    .where({ id: connectionId, workspaceId })
    .update({ needsReconnect: true });
}

/** Removes the connection; its calendars go with it. `false` when not found. */
export async function deleteProviderConnection(
  workspaceId: string,
  connectionId: string,
): Promise<boolean> {
  if (!UUID_PATTERN.test(connectionId)) return false;
  const row = await getDb()
    .orm.public.CalendarProviderConnection.select("id")
    .where({ id: connectionId, workspaceId })
    .delete();
  return row !== null;
}
