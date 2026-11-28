import * as z from "zod";

// ---------------------------------------------------------------------------
// Media storage vocabulary

export const mediaSourceSchema = z.enum([
  "all",
  "myMedia",
  "backgrounds",
  "unsplash",
  "pixabay",
  "canva",
]);
export type MediaSource = z.infer<typeof mediaSourceSchema>;

export const mediaKindSchema = z.enum([
  "photos",
  "videos",
  "audio",
  "docs",
  "other",
]);
export type MediaKind = z.infer<typeof mediaKindSchema>;

export const mediaTypeFilterSchema = z.enum([
  "all",
  ...mediaKindSchema.options,
]);
export type MediaTypeFilter = z.infer<typeof mediaTypeFilterSchema>;

export const mediaSortSchema = z.enum([
  "nameAsc",
  "nameDesc",
  "sizeAsc",
  "sizeDesc",
  "updatedDesc",
  "updatedAsc",
]);
export type MediaSort = z.infer<typeof mediaSortSchema>;

export const mediaViewSchema = z.enum(["grid", "list"]);
export type MediaView = z.infer<typeof mediaViewSchema>;

/**
 * Direct uploads accept files a browser can meaningfully store and share.
 * HTML and executable types are deliberately absent: a shared file is opened
 * from a presigned GET and must never be able to run script in our origin.
 */
export const MEDIA_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/zip",
  "application/octet-stream",
] as const;
export const mediaMimeSchema = z.enum(MEDIA_MIME_TYPES);
export type MediaMime = z.infer<typeof mediaMimeSchema>;

/** Safety ceiling per file, not a storage quota. */
export const MEDIA_MAX_FILE_BYTES = 25 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Records

export const mediaFolderSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  parentId: z.uuid().nullable(),
  createdAt: z.string(),
});
export type MediaFolder = z.infer<typeof mediaFolderSchema>;

export const mediaFileSchema = z.object({
  id: z.uuid(),
  folderId: z.uuid().nullable(),
  name: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  kind: mediaKindSchema,
  tags: z.array(z.string()),
  description: z.string(),
  altText: z.string(),
  uploadedByName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  hasShareLink: z.boolean(),
  downloadUrl: z.string(),
});
export type MediaFile = z.infer<typeof mediaFileSchema>;

export const mediaFolderPathSchema = z.array(
  z.object({ id: z.uuid(), name: z.string() }),
);

// ---------------------------------------------------------------------------
// Inputs

export const mediaIdSchema = z.object({ id: z.uuid() });

export const listMediaFilesSchema = z.object({
  folderId: z.uuid().nullable().optional(),
  search: z.string().max(200).optional().default(""),
  type: mediaTypeFilterSchema.optional().default("all"),
  sort: mediaSortSchema.optional().default("updatedDesc"),
  page: z.number().int().min(1).max(10000).optional().default(1),
  pageSize: z
    .union([z.literal(10), z.literal(20), z.literal(30), z.literal(40)])
    .optional()
    .default(10),
});
export type ListMediaFilesInput = z.infer<typeof listMediaFilesSchema>;

export const mediaCreateFolderSchema = z.object({
  name: z.string().trim().min(1).max(200),
  parentId: z.uuid().nullable().optional(),
});

export const mediaRenameFolderSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(200),
});

export const mediaMoveFolderSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
});

export const mediaCreateUploadSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mime: mediaMimeSchema,
  size: z.number().int().positive().max(MEDIA_MAX_FILE_BYTES),
  folderId: z.uuid().nullable().optional(),
});

export const mediaConfirmUploadSchema = z.object({
  key: z.string().min(1).max(1000),
  name: z.string().trim().min(1).max(255),
  mime: mediaMimeSchema,
  size: z.number().int().positive().max(MEDIA_MAX_FILE_BYTES),
  width: z.number().int().min(1).max(100000).nullable().optional(),
  height: z.number().int().min(1).max(100000).nullable().optional(),
  folderId: z.uuid().nullable().optional(),
});

export const mediaUpdateFileSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(255).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
  description: z.string().max(20_000).optional(),
  altText: z.string().max(250).optional(),
});

export const mediaMoveFileSchema = z.object({
  id: z.uuid(),
  folderId: z.uuid().nullable(),
});

export const mediaImportUrlSchema = z.object({
  url: z.url().max(2000),
  folderId: z.uuid().nullable().optional(),
});

export const mediaReplaceSchema = z.object({
  id: z.uuid(),
  key: z.string().min(1).max(1000),
  name: z.string().trim().min(1).max(255),
  mime: mediaMimeSchema,
  size: z.number().int().positive().max(MEDIA_MAX_FILE_BYTES),
  width: z.number().int().min(1).max(100000).nullable().optional(),
  height: z.number().int().min(1).max(100000).nullable().optional(),
});

export const mediaBulkIdsSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100),
  folderId: z.uuid().nullable().optional(),
});

export const mediaTrashItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("file"),
    id: z.uuid(),
    name: z.string(),
    deletedAt: z.string(),
  }),
  z.object({
    kind: z.literal("folder"),
    id: z.uuid(),
    name: z.string(),
    deletedAt: z.string(),
  }),
]);

// ---------------------------------------------------------------------------
// Outputs

export const listMediaFilesResultSchema = z.object({
  items: z.array(mediaFileSchema),
  total: z.number().int().nonnegative(),
});

export const mediaUploadResultSchema = z.object({
  key: z.string(),
  uploadUrl: z.string(),
  headers: z.record(z.string(), z.string()),
});

export const mediaShareResultSchema = z.object({
  /** Absolute public link. The raw token appears only in this one response. */
  url: z.string(),
  token: z.string(),
});

export const mediaDownloadResultSchema = z.object({ url: z.string() });

export const mediaStorageUsageSchema = z.object({
  usedBytes: z.number().int().nonnegative(),
  modules: z.array(
    z.object({ name: z.string(), bytes: z.number().int().nonnegative() }),
  ),
});

export const mediaTrashResultSchema = z.object({
  items: z.array(mediaTrashItemSchema),
});

export const driveStatusSchema = z.object({
  connected: z.boolean(),
  needsReconsent: z.boolean(),
  accountEmail: z.string().nullable(),
});

export const driveFileSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
});

export const driveListResultSchema = z.object({
  files: z.array(driveFileSchema),
  needsReconsent: z.boolean(),
});

export const driveImportSchema = z.object({
  files: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        name: z.string().min(1).max(255),
        mime: z.string().max(150).optional(),
      }),
    )
    .min(1)
    .max(20),
  folderId: z.uuid().nullable().optional(),
});

/** What an anonymous visitor gets from a share link. No private storage key. */
export const publicSharedMediaSchema = z.object({
  name: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
  downloadUrl: z.string(),
});
