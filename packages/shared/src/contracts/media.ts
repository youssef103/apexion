import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import {
  mediaFolderErrors,
  mediaImportErrors,
  mediaOwnerErrors,
  mediaPublicErrors,
} from "../errors";
import {
  driveImportSchema,
  driveListResultSchema,
  driveStatusSchema,
  listMediaFilesResultSchema,
  listMediaFilesSchema,
  mediaBulkIdsSchema,
  mediaConfirmUploadSchema,
  mediaCreateFolderSchema,
  mediaCreateUploadSchema,
  mediaDownloadResultSchema,
  mediaFolderPathSchema,
  mediaFolderSchema,
  mediaIdSchema,
  mediaFileSchema,
  mediaImportUrlSchema,
  mediaMoveFileSchema,
  mediaMoveFolderSchema,
  mediaRenameFolderSchema,
  mediaReplaceSchema,
  mediaShareResultSchema,
  mediaStorageUsageSchema,
  mediaTrashResultSchema,
  mediaUpdateFileSchema,
  mediaUploadResultSchema,
  publicSharedMediaSchema,
} from "../schemas/media";

const tag = "Media storage";

const idInput = z.object({ folderId: z.uuid().nullable().optional() });
const trashItemInput = z.object({
  kind: z.enum(["file", "folder"]),
  id: z.uuid(),
});

export const mediaStorageContract = {
  media: {
    listFolders: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/folders",
          summary: "List media folders",
          tags: [tag],
        }),
      )
      .input(idInput)
      .output(z.array(mediaFolderSchema)),
    folderPath: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/folders/path",
          summary: "Get a folder's breadcrumb",
          tags: [tag],
        }),
      )
      .input(idInput)
      .output(mediaFolderPathSchema),
    createFolder: oc
      .errors(mediaFolderErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/folders",
          summary: "Create a media folder",
          tags: [tag],
        }),
      )
      .input(mediaCreateFolderSchema)
      .output(mediaFolderSchema),
    renameFolder: oc
      .errors(mediaFolderErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/folders/{id}/name",
          summary: "Rename a media folder",
          tags: [tag],
        }),
      )
      .input(mediaRenameFolderSchema)
      .output(mediaFolderSchema),
    moveFolder: oc
      .errors(mediaFolderErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/folders/{id}/parent",
          summary: "Move a folder",
          tags: [tag],
        }),
      )
      .input(mediaMoveFolderSchema)
      .output(mediaFolderSchema),
    trashFolder: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/folders/{id}/trash",
          summary: "Move a folder and its contents to trash",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(z.object({ ok: z.literal(true) })),
    list: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/files",
          summary: "List media files",
          tags: [tag],
        }),
      )
      .input(listMediaFilesSchema)
      .output(listMediaFilesResultSchema),
    get: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/files/{id}",
          summary: "Get one media file",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(mediaFileSchema),
    createUpload: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files/uploads",
          summary: "Presign a media upload",
          tags: [tag],
        }),
      )
      .input(mediaCreateUploadSchema)
      .output(mediaUploadResultSchema),
    confirmUpload: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files",
          summary: "Save a confirmed media upload",
          tags: [tag],
        }),
      )
      .input(mediaConfirmUploadSchema)
      .output(mediaFileSchema),
    update: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/files/{id}",
          summary: "Edit a media file's metadata",
          tags: [tag],
        }),
      )
      .input(mediaUpdateFileSchema)
      .output(mediaFileSchema),
    replace: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/files/{id}/replace",
          summary: "Replace a media file's bytes",
          tags: [tag],
        }),
      )
      .input(mediaReplaceSchema)
      .output(mediaFileSchema),
    moveFile: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/files/{id}/folder",
          summary: "Move a file to a folder",
          tags: [tag],
        }),
      )
      .input(mediaMoveFileSchema)
      .output(mediaFileSchema),
    getLink: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files/{id}/link",
          summary: "Create a public share link (token shown once)",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(mediaShareResultSchema),
    revokeLink: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/media/files/{id}/link",
          summary: "Revoke a public share link",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(z.object({ ok: z.literal(true) })),
    downloadUrl: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files/{id}/download",
          summary: "Get a presigned download URL",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(mediaDownloadResultSchema),
    importUrl: oc
      .errors(mediaImportErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/import-url",
          summary: "Import a file from a direct URL",
          tags: [tag],
        }),
      )
      .input(mediaImportUrlSchema)
      .output(mediaFileSchema),
    trashFile: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files/{id}/trash",
          summary: "Move a file to trash",
          tags: [tag],
        }),
      )
      .input(mediaIdSchema)
      .output(z.object({ ok: z.literal(true) })),
    restoreItem: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/trash/restore",
          summary: "Restore a file or folder from trash",
          tags: [tag],
        }),
      )
      .input(trashItemInput)
      .output(z.object({ ok: z.literal(true) })),
    deleteTrashItem: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/media/trash/{id}",
          summary: "Permanently delete one trashed item",
          tags: [tag],
        }),
      )
      .input(trashItemInput)
      .output(z.object({ ok: z.literal(true) })),
    trashList: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/trash",
          summary: "List trashed media",
          tags: [tag],
        }),
      )
      .output(mediaTrashResultSchema),
    emptyTrash: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/media/trash",
          summary: "Empty the media trash",
          tags: [tag],
        }),
      )
      .output(z.object({ ok: z.literal(true) })),
    bulkMove: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/media/files/bulk/folder",
          summary: "Move several files to a folder",
          tags: [tag],
        }),
      )
      .input(mediaBulkIdsSchema)
      .output(z.object({ moved: z.number().int() })),
    bulkTrash: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/files/bulk/trash",
          summary: "Move several files to trash",
          tags: [tag],
        }),
      )
      .input(z.object({ ids: z.array(z.uuid()).min(1).max(100) }))
      .output(z.object({ trashed: z.number().int() })),
    storageUsage: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/storage",
          summary: "Get media storage usage",
          tags: [tag],
        }),
      )
      .output(mediaStorageUsageSchema),
    driveStatus: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/drive",
          summary: "Get the Google Drive connection status",
          tags: [tag],
        }),
      )
      .output(driveStatusSchema),
    driveList: oc
      .errors(mediaImportErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/drive/files",
          summary: "List recent Google Drive files",
          tags: [tag],
        }),
      )
      .output(driveListResultSchema),
    driveImport: oc
      .errors(mediaImportErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/media/drive/import",
          summary: "Import selected Google Drive files",
          tags: [tag],
        }),
      )
      .input(driveImportSchema)
      .output(z.array(mediaFileSchema)),
    driveDisconnect: oc
      .errors(mediaOwnerErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/media/drive",
          summary: "Disconnect Google Drive",
          tags: [tag],
        }),
      )
      .output(z.object({ ok: z.literal(true) })),
  },
  mediaPublic: {
    get: oc
      .errors(mediaPublicErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/media/shared/{token}",
          summary: "Resolve a public media share link",
          tags: [tag],
        }),
      )
      .input(z.object({ token: z.string().min(1).max(200) }))
      .output(publicSharedMediaSchema),
  },
};
