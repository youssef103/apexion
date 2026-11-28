import { randomUUID } from "node:crypto";
import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import { asVarchar } from "./varchar";

// ---------------------------------------------------------------------------
// Records

export type MediaFolderRecord = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MediaFileRecord = {
  id: string;
  workspaceId: string;
  folderId: string | null;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  tags: string[];
  description: string;
  altText: string;
  uploadedByName: string;
  shareTokenHash: string | null;
  trashBatchId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

// ---------------------------------------------------------------------------
// Row mappers

const folderFields = [
  "id",
  "workspaceId",
  "parentId",
  "name",
  "deletedAt",
  "createdAt",
  "updatedAt",
] as const;

const fileFields = [
  "id",
  "workspaceId",
  "folderId",
  "name",
  "storageKey",
  "mime",
  "size",
  "width",
  "height",
  "tags",
  "description",
  "altText",
  "uploadedByName",
  "shareTokenHash",
  "trashBatchId",
  "deletedAt",
  "createdAt",
  "updatedAt",
] as const;

type DateLike = { toString(): string };

type FolderRow = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  deletedAt: DateLike | null;
  createdAt: DateLike;
  updatedAt: DateLike;
};

type FileRow = {
  id: string;
  workspaceId: string;
  folderId: string | null;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  tags: readonly string[];
  description: string;
  altText: string;
  uploadedByName: string;
  shareTokenHash: string | null;
  trashBatchId: string | null;
  deletedAt: DateLike | null;
  createdAt: DateLike;
  updatedAt: DateLike;
};

function toFolder(row: FolderRow): MediaFolderRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    parentId: row.parentId,
    name: row.name,
    deletedAt: row.deletedAt ? row.deletedAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toFile(row: FileRow): MediaFileRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    folderId: row.folderId,
    name: row.name,
    storageKey: row.storageKey,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    tags: row.tags ? [...row.tags] : [],
    description: row.description,
    altText: row.altText,
    uploadedByName: row.uploadedByName,
    shareTokenHash: row.shareTokenHash,
    trashBatchId: row.trashBatchId,
    deletedAt: row.deletedAt ? row.deletedAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function db(tx?: Tx) {
  return (tx ?? getDb()).orm.public;
}

// ---------------------------------------------------------------------------
// Folders

export async function listMediaFolders(
  workspaceId: string,
  parentId: string | null = null,
): Promise<MediaFolderRecord[]> {
  const rows = await db()
    .MediaFolder.select(...folderFields)
    .where({ workspaceId, parentId, deletedAt: null })
    .orderBy((f) => f.name.asc())
    .all();
  return rows.map((row) => toFolder(row as FolderRow));
}

export async function getMediaFolder(
  workspaceId: string,
  id: string,
): Promise<MediaFolderRecord | null> {
  const row = await db()
    .MediaFolder.select(...folderFields)
    .where({ id, workspaceId, deletedAt: null })
    .first();
  return row ? toFolder(row as FolderRow) : null;
}

export async function findMediaFolderByName(
  workspaceId: string,
  parentId: string | null,
  name: string,
): Promise<MediaFolderRecord | null> {
  const row = await db()
    .MediaFolder.select(...folderFields)
    .where((f) =>
      and(
        f.workspaceId.eq(workspaceId),
        parentId === null ? f.parentId.isNull() : f.parentId.eq(parentId),
        f.name.eq(asVarchar<200>(name)),
        f.deletedAt.isNull(),
      ),
    )
    .first();
  return row ? toFolder(row as FolderRow) : null;
}

export async function createMediaFolder(input: {
  workspaceId: string;
  parentId: string | null;
  name: string;
}): Promise<MediaFolderRecord> {
  const row = await db()
    .MediaFolder.select(...folderFields)
    .create({
      workspaceId: input.workspaceId,
      parentId: input.parentId,
      name: asVarchar<200>(input.name),
    });
  return toFolder(row as FolderRow);
}

export async function renameMediaFolder(
  workspaceId: string,
  id: string,
  name: string,
): Promise<MediaFolderRecord | null> {
  const row = await db()
    .MediaFolder.select(...folderFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({ name: asVarchar<200>(name) });
  return row ? toFolder(row as FolderRow) : null;
}

export async function moveMediaFolder(
  workspaceId: string,
  id: string,
  parentId: string | null,
): Promise<MediaFolderRecord | null> {
  const row = await db()
    .MediaFolder.select(...folderFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({ parentId });
  return row ? toFolder(row as FolderRow) : null;
}

/** Every non-deleted folder in the workspace, used for breadcrumbs and cycle checks. */
export async function listAllMediaFolders(
  workspaceId: string,
): Promise<MediaFolderRecord[]> {
  const rows = await db()
    .MediaFolder.select(...folderFields)
    .where({ workspaceId, deletedAt: null })
    .all();
  return rows.map((row) => toFolder(row as FolderRow));
}

// ---------------------------------------------------------------------------
// Files

export async function listMediaFiles(
  workspaceId: string,
  input: {
    folderId: string | null | undefined;
    search: string;
    type: string;
    sort: string;
    page: number;
    pageSize: number;
  },
): Promise<{ items: MediaFileRecord[]; total: number }> {
  const rows = await db()
    .MediaFile.select(...fileFields)
    .where((f) =>
      input.folderId === undefined
        ? and(f.workspaceId.eq(workspaceId), f.deletedAt.isNull())
        : and(
            f.workspaceId.eq(workspaceId),
            f.folderId.eq(input.folderId),
            f.deletedAt.isNull(),
          ),
    )
    .all();
  const records = rows.map((row) => toFile(row as FileRow));
  return filterAndSortMediaFiles(records, input);
}

export async function listDeletedMediaFiles(
  workspaceId: string,
): Promise<MediaFileRecord[]> {
  const rows = await db()
    .MediaFile.select(...fileFields)
    .where((f) => and(f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()))
    .orderBy((f) => f.deletedAt.desc())
    .all();
  return rows.map((row) => toFile(row as FileRow));
}

export async function getMediaFile(
  workspaceId: string,
  id: string,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where({ id, workspaceId, deletedAt: null })
    .first();
  return row ? toFile(row as FileRow) : null;
}

/** Public lookup by token hash only; the hash is unguessable and never stored raw. */
export async function findMediaFileByShareTokenHash(
  tokenHash: string,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where({ shareTokenHash: tokenHash, deletedAt: null })
    .first();
  return row ? toFile(row as FileRow) : null;
}

export async function createMediaFile(input: {
  workspaceId: string;
  folderId: string | null;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  uploadedByName: string;
}): Promise<MediaFileRecord> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .create({
      workspaceId: input.workspaceId,
      folderId: input.folderId,
      name: asVarchar<255>(input.name),
      storageKey: input.storageKey,
      mime: asVarchar<150>(input.mime),
      size: input.size,
      width: input.width,
      height: input.height,
      uploadedByName: asVarchar<200>(input.uploadedByName),
    });
  return toFile(row as FileRow);
}

export type MediaFileUpdate = {
  name?: string;
  folderId?: string | null;
  tags?: string[];
  description?: string;
  altText?: string;
  storageKey?: string;
  mime?: string;
  size?: number;
  width?: number | null;
  height?: number | null;
};

export async function updateMediaFile(
  workspaceId: string,
  id: string,
  update: MediaFileUpdate,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({
      ...(update.name !== undefined
        ? { name: asVarchar<255>(update.name) }
        : {}),
      ...(update.folderId !== undefined ? { folderId: update.folderId } : {}),
      ...(update.tags !== undefined ? { tags: update.tags } : {}),
      ...(update.description !== undefined
        ? { description: update.description }
        : {}),
      ...(update.altText !== undefined ? { altText: update.altText } : {}),
      ...(update.storageKey !== undefined
        ? { storageKey: update.storageKey }
        : {}),
      ...(update.mime !== undefined
        ? { mime: asVarchar<150>(update.mime) }
        : {}),
      ...(update.size !== undefined ? { size: update.size } : {}),
      ...(update.width !== undefined ? { width: update.width } : {}),
      ...(update.height !== undefined ? { height: update.height } : {}),
    });
  return row ? toFile(row as FileRow) : null;
}

export async function setMediaShareTokenHash(
  workspaceId: string,
  id: string,
  tokenHash: string | null,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({ shareTokenHash: tokenHash });
  return row ? toFile(row as FileRow) : null;
}

// ---------------------------------------------------------------------------
// Trash and restore

export async function trashMediaFile(
  workspaceId: string,
  id: string,
  batchId: string,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({ deletedAt: Temporal.Now.instant(), trashBatchId: batchId });
  return row ? toFile(row as FileRow) : null;
}

export async function restoreMediaFile(
  workspaceId: string,
  id: string,
): Promise<MediaFileRecord | null> {
  const row = await db()
    .MediaFile.select(...fileFields)
    .where((f) =>
      and(f.id.eq(id), f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()),
    )
    .update({ deletedAt: null, trashBatchId: null });
  return row ? toFile(row as FileRow) : null;
}

export async function restoreMediaFilesByBatch(
  workspaceId: string,
  batchId: string,
): Promise<void> {
  const rows = await db()
    .MediaFile.select("id")
    .where({ workspaceId, trashBatchId: batchId })
    .all();
  for (const row of rows) {
    await db()
      .MediaFile.select("id")
      .where({ id: row.id, workspaceId })
      .update({ deletedAt: null, trashBatchId: null });
  }
}

export async function trashMediaFolderTree(
  workspaceId: string,
  rootId: string,
): Promise<{ files: MediaFileRecord[]; folders: MediaFolderRecord[] } | null> {
  const root = await getMediaFolder(workspaceId, rootId);
  if (!root) return null;
  const [folders, files] = await Promise.all([
    listAllMediaFolders(workspaceId),
    listMediaFilesInTree(workspaceId, rootId),
  ]);
  const folderIds = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (
        folder.parentId &&
        folderIds.has(folder.parentId) &&
        !folderIds.has(folder.id)
      ) {
        folderIds.add(folder.id);
        grew = true;
      }
    }
  }
  const batchId = randomUUID();
  const now = Temporal.Now.instant();
  await getDb().transaction(async (tx) => {
    // Prisma's update() writes a single row even when the filter matches many.
    for (const id of folderIds) {
      await tx.orm.public.MediaFolder.select("id")
        .where({ id, workspaceId, deletedAt: null })
        .update({ deletedAt: now, trashBatchId: batchId });
    }
    for (const file of files) {
      await tx.orm.public.MediaFile.select("id")
        .where({ id: file.id, workspaceId, deletedAt: null })
        .update({ deletedAt: now, trashBatchId: batchId });
    }
  });
  return {
    files: files.map((file) => ({
      ...file,
      deletedAt: now.toString(),
      trashBatchId: batchId,
    })),
    folders: folders
      .filter((folder) => folderIds.has(folder.id))
      .map((folder) => ({
        ...folder,
        deletedAt: now.toString(),
        trashBatchId: batchId,
      })),
  };
}

async function listMediaFilesInTree(
  workspaceId: string,
  rootId: string,
  includeDeleted = false,
): Promise<MediaFileRecord[]> {
  const rows = await db()
    .MediaFile.select(...fileFields)
    .where((f) =>
      includeDeleted
        ? f.workspaceId.eq(workspaceId)
        : and(f.workspaceId.eq(workspaceId), f.deletedAt.isNull()),
    )
    .all();
  const records = rows.map((row) => toFile(row as FileRow));
  const folders = await listAllMediaFolders(workspaceId);
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id);
        grew = true;
      }
    }
  }
  return records.filter(
    (file) => file.folderId !== null && ids.has(file.folderId),
  );
}

export async function restoreMediaFolderTree(
  workspaceId: string,
  id: string,
): Promise<{ files: number; folders: number } | null> {
  const row = await db()
    .MediaFolder.select("trashBatchId")
    .where((f) =>
      and(f.id.eq(id), f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()),
    )
    .first();
  const batchId = (row as { trashBatchId: string | null } | undefined)
    ?.trashBatchId;
  if (!row || !batchId) return null;
  const [files, folders] = await Promise.all([
    db()
      .MediaFile.select("id")
      .where({ workspaceId, trashBatchId: batchId })
      .all(),
    db()
      .MediaFolder.select("id")
      .where({ workspaceId, trashBatchId: batchId })
      .all(),
  ]);
  await getDb().transaction(async (tx) => {
    for (const file of files) {
      await tx.orm.public.MediaFile.select("id")
        .where({ id: file.id, workspaceId })
        .update({ deletedAt: null, trashBatchId: null });
    }
    for (const folder of folders) {
      await tx.orm.public.MediaFolder.select("id")
        .where({ id: folder.id, workspaceId })
        .update({ deletedAt: null, trashBatchId: null });
    }
  });
  return { files: files.length, folders: folders.length };
}

export async function listDeletedMediaFolders(
  workspaceId: string,
): Promise<MediaFolderRecord[]> {
  const rows = await db()
    .MediaFolder.select(...folderFields)
    .where((f) => and(f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()))
    .orderBy((f) => f.deletedAt.desc())
    .all();
  return rows.map((row) => toFolder(row as FolderRow));
}

/** Permanently removes every soft-deleted row; returns storage keys for cleanup. */
export async function emptyMediaTrash(workspaceId: string): Promise<string[]> {
  const keys = await db()
    .MediaFile.select("storageKey")
    .where((f) => and(f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()))
    .all();
  const [fileIds, folderIds] = await Promise.all([
    db()
      .MediaFile.select("id")
      .where((f) => and(f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()))
      .all(),
    db()
      .MediaFolder.select("id")
      .where((f) => and(f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()))
      .all(),
  ]);
  await getDb().transaction(async (tx) => {
    for (const row of fileIds) {
      await tx.orm.public.MediaFile.select("id")
        .where({ id: row.id, workspaceId })
        .delete();
    }
    for (const row of folderIds) {
      await tx.orm.public.MediaFolder.select("id")
        .where({ id: row.id, workspaceId })
        .delete();
    }
  });
  return keys.map((key) => (key as { storageKey: string }).storageKey);
}

export async function deleteMediaFilePermanently(
  workspaceId: string,
  id: string,
): Promise<string | null> {
  const row = await db()
    .MediaFile.select("storageKey")
    .where((f) =>
      and(f.id.eq(id), f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()),
    )
    .first();
  if (!row) return null;
  await db()
    .MediaFile.select("id")
    .where((f) =>
      and(f.id.eq(id), f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()),
    )
    .delete();
  return (row as { storageKey: string }).storageKey;
}

export async function deleteMediaFolderPermanently(
  workspaceId: string,
  id: string,
): Promise<string[]> {
  const row = await db()
    .MediaFolder.select("trashBatchId")
    .where((f) =>
      and(f.id.eq(id), f.workspaceId.eq(workspaceId), f.deletedAt.isNotNull()),
    )
    .first();
  if (!row) return [];
  const batchId = (row as { trashBatchId: string | null }).trashBatchId;
  const files = await db()
    .MediaFile.select("id", "storageKey")
    .where((f) =>
      batchId
        ? and(f.workspaceId.eq(workspaceId), f.trashBatchId.eq(batchId))
        : and(f.workspaceId.eq(workspaceId), f.folderId.eq(id)),
    )
    .all();
  const folderIds = await db()
    .MediaFolder.select("id")
    .where((f) =>
      batchId
        ? and(f.workspaceId.eq(workspaceId), f.trashBatchId.eq(batchId))
        : and(f.workspaceId.eq(workspaceId), f.id.eq(id)),
    )
    .all();
  await getDb().transaction(async (tx) => {
    for (const row of files) {
      await tx.orm.public.MediaFile.select("id")
        .where({ id: row.id, workspaceId })
        .delete();
    }
    for (const row of folderIds) {
      await tx.orm.public.MediaFolder.select("id")
        .where({ id: row.id, workspaceId })
        .delete();
    }
  });
  return files.map((file) => (file as { storageKey: string }).storageKey);
}

// ---------------------------------------------------------------------------
// Storage totals

export async function sumMediaStorage(workspaceId: string): Promise<number> {
  const plan = getDb().raw
    .sql`SELECT coalesce(sum(size), 0)::int AS total FROM media_files WHERE workspace_id = ${workspaceId}::uuid AND deleted_at IS NULL`
    .returnsRow({ total: "pg/int4@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows[0]?.total ?? 0;
}

// ---------------------------------------------------------------------------
// Pure list helpers (exported for tests)

export function filterAndSortMediaFiles(
  records: MediaFileRecord[],
  input: {
    search: string;
    type: string;
    sort: string;
    page: number;
    pageSize: number;
  },
): { items: MediaFileRecord[]; total: number } {
  const search = input.search.trim().toLowerCase();
  const filtered = records.filter((record) => {
    if (input.type !== "all" && mediaKindFromMime(record.mime) !== input.type) {
      return false;
    }
    return search ? record.name.toLowerCase().includes(search) : true;
  });
  const factor = ["nameDesc", "sizeDesc", "updatedDesc"].includes(input.sort)
    ? -1
    : 1;
  filtered.sort((a, b) => {
    if (input.sort.startsWith("name")) {
      return factor * a.name.localeCompare(b.name);
    }
    if (input.sort.startsWith("size")) {
      return factor * (a.size - b.size);
    }
    return factor * (Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
  });
  const start = (Math.max(1, input.page) - 1) * input.pageSize;
  return {
    items: filtered.slice(start, start + input.pageSize),
    total: filtered.length,
  };
}

export function mediaKindFromMime(
  mime: string,
): "photos" | "videos" | "audio" | "docs" | "other" {
  const value = mime.toLowerCase();
  if (value.startsWith("image/")) return "photos";
  if (value.startsWith("video/")) return "videos";
  if (value.startsWith("audio/")) return "audio";
  if (
    [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "text/markdown",
      "text/csv",
    ].includes(value)
  ) {
    return "docs";
  }
  return "other";
}
