import { getDb } from "./client";

/** Knowledge base intake settings as stored on the workspace. */
export type KnowledgeSettingsRecord = {
  /** The largest accepted document, in bytes. */
  maxFileBytes: number;
  /** The document types the workspace accepts; may be empty. */
  enabledTypes: string[];
};

export type KnowledgeSettingsUpdate = {
  maxFileBytes: number;
  enabledTypes: readonly string[];
};

const settingsFields = [
  "knowledgeMaxFileBytes",
  "knowledgeEnabledTypes",
] as const;

function toRecord(row: {
  knowledgeMaxFileBytes: number;
  knowledgeEnabledTypes: readonly string[];
}): KnowledgeSettingsRecord {
  return {
    maxFileBytes: row.knowledgeMaxFileBytes,
    enabledTypes: [...row.knowledgeEnabledTypes],
  };
}

/** `null` when the workspace does not exist. */
export async function getKnowledgeSettings(
  workspaceId: string,
): Promise<KnowledgeSettingsRecord | null> {
  const row = await getDb()
    .orm.public.Workspace.select(...settingsFields)
    .where({ id: workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/** Saves both settings in one update. `null` when the workspace does not exist. */
export async function updateKnowledgeSettings(
  workspaceId: string,
  settings: KnowledgeSettingsUpdate,
): Promise<KnowledgeSettingsRecord | null> {
  const row = await getDb()
    .orm.public.Workspace.select(...settingsFields)
    .where({ id: workspaceId })
    .update({
      knowledgeMaxFileBytes: settings.maxFileBytes,
      knowledgeEnabledTypes: [...settings.enabledTypes],
    });
  return row ? toRecord(row) : null;
}
