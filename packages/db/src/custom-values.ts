import { getDb } from "./client";
import { isUniqueViolation } from "./errors";
import {
  recordAuditLogEvent,
  type AuditActor,
  type AuditLogActionValue,
} from "./audit-log";
import { asVarchar } from "./varchar";

export class CustomValueExistsError extends Error {
  constructor() {
    super("A custom value with that key already exists in this workspace.");
    this.name = "CustomValueExistsError";
  }
}

export class CustomValueFolderExistsError extends Error {
  constructor() {
    super("A folder with that name already exists in this workspace.");
    this.name = "CustomValueFolderExistsError";
  }
}

export class CustomValueFolderNotFoundError extends Error {
  constructor() {
    super("That custom value folder doesn't exist in this workspace.");
    this.name = "CustomValueFolderNotFoundError";
  }
}

export type CustomValueFolderRecord = {
  id: string;
  workspaceId: string;
  name: string;
};

export type CustomValueRecord = {
  id: string;
  workspaceId: string;
  folderId: string | null;
  folderName: string | null;
  name: string;
  key: string;
  value: string;
};

export type CustomValueSave = {
  name: string;
  key: string;
  value: string;
  folderId?: string | null;
};

const valueFields = [
  "id",
  "workspaceId",
  "folderId",
  "name",
  "key",
  "value",
] as const;
const folderFields = ["id", "workspaceId", "name"] as const;

function bounded(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

function details(value: string): string {
  return bounded(value, 1000);
}

async function folderNameFor(
  workspaceId: string,
  folderId: string | null,
): Promise<string | null> {
  if (!folderId) return null;
  const folder = await getDb()
    .orm.public.CustomValueFolder.select("name")
    .where({ id: folderId, workspaceId })
    .first();
  if (!folder) throw new CustomValueFolderNotFoundError();
  return folder.name;
}

async function readCustomValue(
  workspaceId: string,
  id: string,
): Promise<CustomValueRecord | null> {
  const value = await getDb()
    .orm.public.CustomValue.select(...valueFields)
    .where({ id, workspaceId })
    .first();
  if (!value) return null;
  return {
    ...value,
    folderName: value.folderId
      ? await folderNameFor(workspaceId, value.folderId)
      : null,
  };
}

export async function listCustomValueFolders(
  workspaceId: string,
): Promise<CustomValueFolderRecord[]> {
  return getDb()
    .orm.public.CustomValueFolder.select(...folderFields)
    .where({ workspaceId })
    .orderBy((folder) => folder.name.asc())
    .all();
}

export async function listCustomValues(
  workspaceId: string,
): Promise<CustomValueRecord[]> {
  const [values, folders] = await Promise.all([
    getDb()
      .orm.public.CustomValue.select(...valueFields)
      .where({ workspaceId })
      .orderBy((value) => value.name.asc())
      .all(),
    listCustomValueFolders(workspaceId),
  ]);
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));
  return values.map((value) => ({
    ...value,
    folderName: value.folderId ? (names.get(value.folderId) ?? null) : null,
  }));
}

function emit(
  tx: Parameters<typeof recordAuditLogEvent>[0],
  workspaceId: string,
  name: string,
  action: AuditLogActionValue,
  actor: AuditActor,
  detail: string,
): Promise<void> {
  return recordAuditLogEvent(tx, workspaceId, {
    name,
    module: "custom_values",
    action,
    actor,
    details: details(detail),
  });
}

export async function createCustomValue(
  workspaceId: string,
  input: CustomValueSave,
  actor: AuditActor,
): Promise<CustomValueRecord> {
  const folderName = await folderNameFor(workspaceId, input.folderId ?? null);
  const id = await getDb().transaction(async (tx) => {
    try {
      const created = await tx.orm.public.CustomValue.select("id").create({
        workspaceId,
        folderId: input.folderId ?? null,
        name: asVarchar<120>(input.name),
        key: asVarchar<120>(input.key),
        value: input.value,
      });
      await emit(
        tx,
        workspaceId,
        input.name,
        "created",
        actor,
        `Added “${input.name}” (${input.key})${
          folderName ? ` to ${folderName}` : ""
        }.`,
      );
      return created.id;
    } catch (error) {
      if (
        isUniqueViolation(error, {
          prefix: "custom_values_workspace_id_key_key",
        })
      ) {
        throw new CustomValueExistsError();
      }
      throw error;
    }
  });
  const value = await readCustomValue(workspaceId, id);
  if (!value) throw new Error("The custom value is gone.");
  return value;
}

export async function updateCustomValue(
  workspaceId: string,
  id: string,
  input: CustomValueSave,
  actor: AuditActor,
): Promise<CustomValueRecord | null> {
  const existing = await readCustomValue(workspaceId, id);
  if (!existing) return null;
  const folderName = await folderNameFor(workspaceId, input.folderId ?? null);
  await getDb().transaction(async (tx) => {
    try {
      await tx.orm.public.CustomValue.select("id")
        .where({ id, workspaceId })
        .update({
          folderId: input.folderId ?? null,
          name: asVarchar<120>(input.name),
          key: asVarchar<120>(input.key),
          value: input.value,
        });
    } catch (error) {
      if (
        isUniqueViolation(error, {
          prefix: "custom_values_workspace_id_key_key",
        })
      ) {
        throw new CustomValueExistsError();
      }
      throw error;
    }
    const changed = [
      existing.name !== input.name ? "name" : null,
      existing.key !== input.key ? "key" : null,
      existing.value !== input.value ? "value" : null,
      existing.folderName !== folderName ? "folder" : null,
    ].filter((field): field is string => field !== null);
    await emit(
      tx,
      workspaceId,
      input.name,
      "updated",
      actor,
      `Updated “${input.name}” (${input.key}).${
        changed.length ? ` Changed: ${changed.join(", ")}.` : ""
      }`,
    );
  });
  return readCustomValue(workspaceId, id);
}

export async function deleteCustomValue(
  workspaceId: string,
  id: string,
  actor: AuditActor,
): Promise<boolean> {
  const existing = await readCustomValue(workspaceId, id);
  if (!existing) return false;
  await getDb().transaction(async (tx) => {
    await tx.orm.public.CustomValue.select("id")
      .where({ id, workspaceId })
      .delete();
    await emit(
      tx,
      workspaceId,
      existing.name,
      "deleted",
      actor,
      `Deleted “${existing.name}” (${existing.key})${
        existing.folderName ? ` from ${existing.folderName}` : ""
      }.`,
    );
  });
  return true;
}

export async function createCustomValueFolder(
  workspaceId: string,
  name: string,
  actor: AuditActor,
): Promise<CustomValueFolderRecord> {
  try {
    return await getDb().transaction(async (tx) => {
      const folder = await tx.orm.public.CustomValueFolder.select(
        ...folderFields,
      ).create({ workspaceId, name: asVarchar<120>(name) });
      await emit(
        tx,
        workspaceId,
        name,
        "created",
        actor,
        `Added folder “${name}”.`,
      );
      return folder;
    });
  } catch (error) {
    if (
      isUniqueViolation(error, {
        prefix: "custom_value_folders_workspace_id_name_key",
      })
    ) {
      throw new CustomValueFolderExistsError();
    }
    throw error;
  }
}

export async function renameCustomValueFolder(
  workspaceId: string,
  id: string,
  name: string,
  actor: AuditActor,
): Promise<CustomValueFolderRecord | null> {
  const existing = await getDb()
    .orm.public.CustomValueFolder.select("id", "name")
    .where({ id, workspaceId })
    .first();
  if (!existing) return null;
  try {
    await getDb().transaction(async (tx) => {
      await tx.orm.public.CustomValueFolder.select("id")
        .where({ id, workspaceId })
        .update({ name: asVarchar<120>(name) });
      await emit(
        tx,
        workspaceId,
        name,
        "updated",
        actor,
        `Renamed folder “${existing.name}” to “${name}”.`,
      );
    });
  } catch (error) {
    if (
      isUniqueViolation(error, {
        prefix: "custom_value_folders_workspace_id_name_key",
      })
    ) {
      throw new CustomValueFolderExistsError();
    }
    throw error;
  }
  const folder = await getDb()
    .orm.public.CustomValueFolder.select(...folderFields)
    .where({ id, workspaceId })
    .first();
  return folder ?? null;
}

export async function deleteCustomValueFolder(
  workspaceId: string,
  id: string,
  actor: AuditActor,
): Promise<boolean> {
  const existing = await getDb()
    .orm.public.CustomValueFolder.select("name")
    .where({ id, workspaceId })
    .first();
  if (!existing) return false;
  await getDb().transaction(async (tx) => {
    await tx.orm.public.CustomValueFolder.select("id")
      .where({ id, workspaceId })
      .delete();
    await emit(
      tx,
      workspaceId,
      existing.name,
      "deleted",
      actor,
      `Deleted folder “${existing.name}”. Its values stay without a folder.`,
    );
  });
  return true;
}
