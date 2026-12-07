import "server-only";
import { randomBytes } from "node:crypto";
import {
  clearMediaDriveConnection,
  createMediaFile,
  createMediaFolder,
  deleteMediaFilePermanently,
  deleteMediaFolderPermanently,
  emptyMediaTrash,
  findMediaFileByShareTokenHash,
  findMediaFolderByName,
  getMediaDriveConnection,
  getMediaFile,
  getMediaFolder,
  listAllMediaFolders,
  listDeletedMediaFiles,
  listDeletedMediaFolders,
  listMediaFiles,
  listMediaFolders,
  mediaKindFromMime,
  moveMediaFolder,
  renameMediaFolder,
  restoreMediaFile,
  restoreMediaFolderTree,
  setMediaShareTokenHash,
  sumMediaStorage,
  trashMediaFile,
  trashMediaFolderTree,
  updateMediaFile,
  type MediaFileRecord,
  type MediaFolderRecord,
} from "@systemcraft/db";
import {
  DriveApiDisabledError,
  DriveNotConnectedError,
  MediaFolderCycleError,
  MediaFolderExistsError,
  MediaImportError,
  MediaNotFoundError,
  MediaShareInvalidError,
  MediaUploadInvalidError,
  MEDIA_MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  type MediaMime,
} from "@systemcraft/shared";
import { assertFeature } from "../feature-guard";
import { base, ownerProcedure } from "../procedures";
import { wouldCreateFolderCycle } from "@/lib/media/folder-tree";
import {
  hashShareToken,
  newShareToken,
  shareUrl,
} from "@/lib/media/share-token";
import {
  downloadMediaFromUrl,
  MediaImportFailure,
} from "@/lib/media/import-url";
import {
  decryptDriveTokens,
  downloadDriveFile,
  listDriveFiles,
  revokeDriveToken,
} from "@/lib/google-drive/oauth";
import { getDriveAccessToken } from "@/lib/google-drive/connection";
import {
  deleteMediaObjectQuietly,
  headMediaObject,
  isMediaFileKey,
  mediaFileKey,
  presignMediaDownload,
  presignMediaUpload,
  storeMediaBytes,
} from "@/platform/storage/media-files";

const TRASH_BATCH = () => randomBytes(16).toString("hex");

type Features = Parameters<typeof assertFeature>[0];

function guard(features: Features): void {
  assertFeature(features, "mediaStorage");
}

function toFile(record: MediaFileRecord) {
  return {
    id: record.id,
    folderId: record.folderId,
    name: record.name,
    mime: record.mime,
    size: record.size,
    width: record.width,
    height: record.height,
    kind: mediaKindFromMime(record.mime),
    tags: record.tags,
    description: record.description,
    altText: record.altText,
    uploadedByName: record.uploadedByName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    hasShareLink: Boolean(record.shareTokenHash),
    // A same-origin path, not a storage URL. The route checks the session and
    // workspace, so a copied link does not open another workspace's file.
    downloadUrl: `/api/media/${record.id}`,
  };
}

function toFolder(record: MediaFolderRecord) {
  return {
    id: record.id,
    name: record.name,
    parentId: record.parentId,
    createdAt: record.createdAt,
  };
}

async function requireFile(
  workspaceId: string,
  id: string,
): Promise<MediaFileRecord> {
  const file = await getMediaFile(workspaceId, id);
  if (!file) throw new MediaNotFoundError();
  return file;
}

async function requireFolder(
  workspaceId: string,
  id: string,
): Promise<MediaFolderRecord> {
  const folder = await getMediaFolder(workspaceId, id);
  if (!folder) throw new MediaNotFoundError();
  return folder;
}

async function requireFolderInput(
  workspaceId: string,
  folderId: string | null | undefined,
): Promise<void> {
  if (folderId) await requireFolder(workspaceId, folderId);
}

async function assertFolderNameAvailable(
  workspaceId: string,
  parentId: string | null,
  name: string,
  exceptId?: string,
): Promise<void> {
  const existing = await findMediaFolderByName(workspaceId, parentId, name);
  if (existing && existing.id !== exceptId) throw new MediaFolderExistsError();
}

function mimeOrOctet(value: string): MediaMime {
  return MEDIA_MIME_TYPES.some((type) => type === value)
    ? (value as MediaMime)
    : "application/octet-stream";
}

// ---------------------------------------------------------------------------
// Folders

export const listFolders = ownerProcedure.media.listFolders.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const folders = await listMediaFolders(
      context.workspaceId,
      input.folderId ?? null,
    );
    return folders.map(toFolder);
  },
);

export const folderPath = ownerProcedure.media.folderPath.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    if (input.folderId)
      await requireFolder(context.workspaceId, input.folderId);
    const folders = await listAllMediaFolders(context.workspaceId);
    const path: { id: string; name: string }[] = [];
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    let current = input.folderId ? byId.get(input.folderId) : undefined;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      path.unshift({ id: current.id, name: current.name });
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return path;
  },
);

export const createFolder = ownerProcedure.media.createFolder.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const parentId = input.parentId ?? null;
    await requireFolderInput(context.workspaceId, parentId);
    await assertFolderNameAvailable(context.workspaceId, parentId, input.name);
    const folder = await createMediaFolder({
      workspaceId: context.workspaceId,
      parentId,
      name: input.name,
    });
    return toFolder(folder);
  },
);

export const renameFolder = ownerProcedure.media.renameFolder.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const folder = await requireFolder(context.workspaceId, input.id);
    await assertFolderNameAvailable(
      context.workspaceId,
      folder.parentId,
      input.name,
      folder.id,
    );
    const updated = await renameMediaFolder(
      context.workspaceId,
      input.id,
      input.name,
    );
    if (!updated) throw new MediaNotFoundError();
    return toFolder(updated);
  },
);

export const moveFolder = ownerProcedure.media.moveFolder.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const folder = await requireFolder(context.workspaceId, input.id);
    if (input.parentId) {
      await requireFolder(context.workspaceId, input.parentId);
    }
    const folders = await listAllMediaFolders(context.workspaceId);
    if (wouldCreateFolderCycle(folders, folder.id, input.parentId)) {
      throw new MediaFolderCycleError();
    }
    await assertFolderNameAvailable(
      context.workspaceId,
      input.parentId,
      folder.name,
      folder.id,
    );
    const moved = await moveMediaFolder(
      context.workspaceId,
      folder.id,
      input.parentId,
    );
    if (!moved) throw new MediaNotFoundError();
    return toFolder(moved);
  },
);

export const trashFolder = ownerProcedure.media.trashFolder.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolder(context.workspaceId, input.id);
    const trashed = await trashMediaFolderTree(context.workspaceId, input.id);
    if (!trashed) throw new MediaNotFoundError();
    return { ok: true as const };
  },
);

// ---------------------------------------------------------------------------
// Files

export const list = ownerProcedure.media.list.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolderInput(context.workspaceId, input.folderId);
    const result = await listMediaFiles(context.workspaceId, {
      folderId: input.folderId,
      search: input.search,
      type: input.type,
      sort: input.sort,
      page: input.page,
      pageSize: input.pageSize,
    });
    return {
      items: await Promise.all(result.items.map(toFile)),
      total: result.total,
    };
  },
);

export const get = ownerProcedure.media.get.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    return toFile(await requireFile(context.workspaceId, input.id));
  },
);

export const createUpload = ownerProcedure.media.createUpload.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolderInput(context.workspaceId, input.folderId);
    const key = mediaFileKey(context.workspaceId, input.name);
    const upload = await presignMediaUpload(key, input.mime, input.size);
    return { key, uploadUrl: upload.uploadUrl, headers: upload.headers };
  },
);

export const confirmUpload = ownerProcedure.media.confirmUpload.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    if (!isMediaFileKey(context.workspaceId, input.key)) {
      throw new MediaUploadInvalidError();
    }
    const stored = await headMediaObject(input.key);
    if (
      !stored ||
      Math.abs(stored.size - input.size) > 1 ||
      (stored.mime && stored.mime !== input.mime)
    ) {
      await deleteMediaObjectQuietly(input.key);
      throw new MediaUploadInvalidError();
    }
    await requireFolderInput(context.workspaceId, input.folderId);
    const record = await createMediaFile({
      workspaceId: context.workspaceId,
      folderId: input.folderId ?? null,
      name: input.name,
      storageKey: input.key,
      mime: input.mime,
      size: stored.size,
      width: input.width ?? null,
      height: input.height ?? null,
      uploadedByName: context.member.name,
    });
    return toFile(record);
  },
);

export const update = ownerProcedure.media.update.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFile(context.workspaceId, input.id);
    const updated = await updateMediaFile(context.workspaceId, input.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.altText !== undefined ? { altText: input.altText } : {}),
    });
    if (!updated) throw new MediaNotFoundError();
    return toFile(updated);
  },
);

export const replace = ownerProcedure.media.replace.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const file = await requireFile(context.workspaceId, input.id);
    if (!isMediaFileKey(context.workspaceId, input.key)) {
      throw new MediaUploadInvalidError();
    }
    const stored = await headMediaObject(input.key);
    if (!stored || Math.abs(stored.size - input.size) > 1) {
      await deleteMediaObjectQuietly(input.key);
      throw new MediaUploadInvalidError();
    }
    const updated = await updateMediaFile(context.workspaceId, file.id, {
      storageKey: input.key,
      name: input.name,
      mime: input.mime,
      size: stored.size,
      width: input.width ?? null,
      height: input.height ?? null,
    });
    if (!updated) throw new MediaNotFoundError();
    await deleteMediaObjectQuietly(file.storageKey);
    return toFile(updated);
  },
);

export const moveFile = ownerProcedure.media.moveFile.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFile(context.workspaceId, input.id);
    await requireFolderInput(context.workspaceId, input.folderId);
    const updated = await updateMediaFile(context.workspaceId, input.id, {
      folderId: input.folderId,
    });
    if (!updated) throw new MediaNotFoundError();
    return toFile(updated);
  },
);

export const getLink = ownerProcedure.media.getLink.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFile(context.workspaceId, input.id);
    const token = newShareToken();
    const updated = await setMediaShareTokenHash(
      context.workspaceId,
      input.id,
      hashShareToken(token),
    );
    if (!updated) throw new MediaNotFoundError();
    return {
      url: shareUrl(process.env["NEXT_PUBLIC_APP_URL"], token),
      token,
    };
  },
);

export const revokeLink = ownerProcedure.media.revokeLink.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFile(context.workspaceId, input.id);
    await setMediaShareTokenHash(context.workspaceId, input.id, null);
    return { ok: true as const };
  },
);

export const downloadUrl = ownerProcedure.media.downloadUrl.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const file = await requireFile(context.workspaceId, input.id);
    if (!isMediaFileKey(context.workspaceId, file.storageKey)) {
      throw new MediaNotFoundError();
    }
    return { url: await presignMediaDownload(file.storageKey) };
  },
);

// ---------------------------------------------------------------------------
// URL import

export const importUrl = ownerProcedure.media.importUrl.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolderInput(context.workspaceId, input.folderId);
    let downloaded;
    try {
      downloaded = await downloadMediaFromUrl(input.url);
    } catch (error) {
      const reason =
        error instanceof MediaImportFailure
          ? error.reason
          : "The download failed.";
      throw new MediaImportError({ data: { reason } });
    }
    const key = mediaFileKey(context.workspaceId, downloaded.name);
    await storeMediaBytes(key, downloaded.bytes, downloaded.mime);
    const record = await createMediaFile({
      workspaceId: context.workspaceId,
      folderId: input.folderId ?? null,
      name: downloaded.name,
      storageKey: key,
      mime: downloaded.mime,
      size: downloaded.bytes.byteLength,
      width: null,
      height: null,
      uploadedByName: context.member.name,
    });
    return toFile(record);
  },
);

// ---------------------------------------------------------------------------
// Trash

export const trashFile = ownerProcedure.media.trashFile.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFile(context.workspaceId, input.id);
    await trashMediaFile(context.workspaceId, input.id, TRASH_BATCH());
    return { ok: true as const };
  },
);

export const restoreItem = ownerProcedure.media.restoreItem.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    if (input.kind === "file") {
      const restored = await restoreMediaFile(context.workspaceId, input.id);
      if (!restored) throw new MediaNotFoundError();
    } else {
      const restored = await restoreMediaFolderTree(
        context.workspaceId,
        input.id,
      );
      if (!restored) throw new MediaNotFoundError();
    }
    return { ok: true as const };
  },
);

export const deleteTrashItem = ownerProcedure.media.deleteTrashItem.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    let storageKeys: string[];
    if (input.kind === "file") {
      const key = await deleteMediaFilePermanently(
        context.workspaceId,
        input.id,
      );
      storageKeys = key ? [key] : [];
    } else {
      storageKeys = await deleteMediaFolderPermanently(
        context.workspaceId,
        input.id,
      );
    }
    await Promise.all(storageKeys.map(deleteMediaObjectQuietly));
    return { ok: true as const };
  },
);

export const trashList = ownerProcedure.media.trashList.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const [files, folders] = await Promise.all([
      listDeletedMediaFiles(context.workspaceId),
      listDeletedMediaFolders(context.workspaceId),
    ]);
    return {
      items: [
        ...files.map((file) => ({
          kind: "file" as const,
          id: file.id,
          name: file.name,
          deletedAt: file.deletedAt ?? file.updatedAt,
        })),
        ...folders.map((folder) => ({
          kind: "folder" as const,
          id: folder.id,
          name: folder.name,
          deletedAt: folder.deletedAt ?? folder.updatedAt,
        })),
      ].sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt)),
    };
  },
);

export const emptyTrash = ownerProcedure.media.emptyTrash.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const keys = await emptyMediaTrash(context.workspaceId);
    await Promise.all(keys.map(deleteMediaObjectQuietly));
    return { ok: true as const };
  },
);

export const bulkMove = ownerProcedure.media.bulkMove.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolderInput(context.workspaceId, input.folderId);
    const results = await Promise.all(
      input.ids.map((id) =>
        updateMediaFile(context.workspaceId, id, {
          folderId: input.folderId ?? null,
        }),
      ),
    );
    return { moved: results.filter(Boolean).length };
  },
);

export const bulkTrash = ownerProcedure.media.bulkTrash.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    const batch = TRASH_BATCH();
    const results = await Promise.all(
      input.ids.map((id) => trashMediaFile(context.workspaceId, id, batch)),
    );
    return { trashed: results.filter(Boolean).length };
  },
);

export const storageUsage = ownerProcedure.media.storageUsage.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const usedBytes = await sumMediaStorage(context.workspaceId);
    return {
      usedBytes,
      modules: [{ name: "Media storage", bytes: usedBytes }],
    };
  },
);

// ---------------------------------------------------------------------------
// Google Drive

export const driveStatus = ownerProcedure.media.driveStatus.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const record = await getMediaDriveConnection(context.workspaceId);
    if (!record) {
      return { connected: false, needsReconsent: false, accountEmail: null };
    }
    let needsReconsent = record.needsReconsent;
    try {
      const tokens = decryptDriveTokens(record);
      if (!tokens.refreshToken) needsReconsent = true;
    } catch {
      needsReconsent = true;
    }
    return {
      connected: true,
      needsReconsent,
      accountEmail: record.accountEmail,
    };
  },
);

export const driveList = ownerProcedure.media.driveList.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const session = await getDriveAccessToken(context.workspaceId);
    if (!session) throw new DriveNotConnectedError();
    try {
      const files = await listDriveFiles(session.accessToken);
      return { files, needsReconsent: session.needsReconsent };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/API is not enabled/i.test(message))
        throw new DriveApiDisabledError();
      console.error("Drive list failed:", message);
      throw new DriveNotConnectedError();
    }
  },
);

export const driveImport = ownerProcedure.media.driveImport.handler(
  async ({ context, input }) => {
    guard(context.workspaceFeatures);
    await requireFolderInput(context.workspaceId, input.folderId);
    const session = await getDriveAccessToken(context.workspaceId);
    if (!session) throw new DriveNotConnectedError();
    const imported = [];
    for (const selected of input.files) {
      let bytes: Uint8Array;
      try {
        bytes = await downloadDriveFile(selected.id, session.accessToken);
      } catch {
        continue;
      }
      if (bytes.byteLength === 0 || bytes.byteLength > MEDIA_MAX_FILE_BYTES) {
        continue;
      }
      const mime = mimeOrOctet(selected.mime ?? "application/octet-stream");
      const key = mediaFileKey(context.workspaceId, selected.name);
      await storeMediaBytes(key, bytes, mime);
      const record = await createMediaFile({
        workspaceId: context.workspaceId,
        folderId: input.folderId ?? null,
        name: selected.name,
        storageKey: key,
        mime,
        size: bytes.byteLength,
        width: null,
        height: null,
        uploadedByName: context.member.name,
      });
      imported.push(await toFile(record));
    }
    return imported;
  },
);

export const driveDisconnect = ownerProcedure.media.driveDisconnect.handler(
  async ({ context }) => {
    guard(context.workspaceFeatures);
    const record = await getMediaDriveConnection(context.workspaceId);
    if (record) {
      try {
        const tokens = decryptDriveTokens(record);
        if (tokens.refreshToken) void revokeDriveToken(tokens.refreshToken);
      } catch {
        // The local row is still removed; a corrupt token can't be revoked.
      }
    }
    await clearMediaDriveConnection(context.workspaceId);
    return { ok: true as const };
  },
);

// ---------------------------------------------------------------------------
// Public share links

export const publicGet = base.mediaPublic.get.handler(async ({ input }) => {
  const file = await findMediaFileByShareTokenHash(hashShareToken(input.token));
  if (!file || !isMediaFileKey(file.workspaceId, file.storageKey)) {
    throw new MediaShareInvalidError();
  }
  return {
    name: file.name,
    mime: file.mime,
    size: file.size,
    downloadUrl: await presignMediaDownload(file.storageKey),
  };
});
