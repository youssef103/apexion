import * as z from "zod";

import {
  KNOWLEDGE_MAX_FILE_BYTES_MAX,
  knowledgeSettingsSchema,
} from "./knowledge-settings.ts";

export const SOURCE_STATUSES = [
  "uploaded",
  "processing",
  "ready",
  "failed",
] as const;
export const sourceStatusSchema = z.enum(SOURCE_STATUSES);
export type SourceStatus = z.infer<typeof sourceStatusSchema>;

export const SOURCE_KINDS = [
  "file",
  "text",
  "link",
  "faq",
  "rich_text",
  "table",
  "crawl",
] as const;
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export type SourceKind = z.infer<typeof sourceKindSchema>;

/** PRD L-3. */
export const SOURCE_MAX_BYTES = 10 * 1024 * 1024;
export const TEXT_SOURCE_MAX_LENGTH = 50_000;
export const SOURCE_TITLE_MAX_LENGTH = 120;
export const SOURCE_FILE_NAME_MAX_LENGTH = 200;

export const SOURCE_FILE_TYPES = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".md": "text/markdown",
  ".txt": "text/plain",
} as const;
export type SourceFileExtension = keyof typeof SOURCE_FILE_TYPES;
export type SourceMimeType = (typeof SOURCE_FILE_TYPES)[SourceFileExtension];
export const SOURCE_FILE_EXTENSIONS = Object.keys(
  SOURCE_FILE_TYPES,
) as SourceFileExtension[];

/** The supported extension of a file name, lowercased, or `null`. */
export function sourceFileExtension(name: string): SourceFileExtension | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  const extension = name.slice(dot).toLowerCase();
  return extension in SOURCE_FILE_TYPES
    ? (extension as SourceFileExtension)
    : null;
}

/**
 * Source files live at `workspaces/<workspaceId>/sources/<sourceId>.<ext>` in
 * the `uploads` bucket. Attachments will share the bucket under another
 * prefix, so the ingest trigger and every check match this exact shape.
 */
export function sourceStorageKey(
  workspaceId: string,
  sourceId: string,
  extension: SourceFileExtension,
): string {
  return `workspaces/${workspaceId}/sources/${sourceId}${extension}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SOURCE_KEY_PATTERN = new RegExp(
  `^workspaces/(${UUID})/sources/(${UUID})(${SOURCE_FILE_EXTENSIONS.map(
    (extension) => extension.replace(".", "\\."),
  ).join("|")})$`,
);

/** Parses a key made by `sourceStorageKey`; `null` for anything else. */
export function parseSourceStorageKey(key: string): {
  workspaceId: string;
  sourceId: string;
  extension: SourceFileExtension;
} | null {
  const match = SOURCE_KEY_PATTERN.exec(key);
  if (!match) return null;
  const [, workspaceId, sourceId, extension] = match;
  if (!workspaceId || !sourceId || !extension) return null;
  return {
    workspaceId,
    sourceId,
    extension: extension as SourceFileExtension,
  };
}

export const sourceSchema = z.object({
  id: z.string(),
  kind: sourceKindSchema,
  /** The file name, the title of a text source, or a link's readable name. */
  name: z.string(),
  status: sourceStatusSchema,
  /**
   * A readable reason for the latest failed processing. On a `ready` source it
   * means a newer version failed and the previous one is still answering.
   */
  error: z.string().nullable(),
  /** Bytes for files and links, characters for text sources. */
  size: z.number().int(),
  chunkCount: z.number().int(),
  /** The web address of a link source; `null` for file and text sources. */
  url: z
    .string()
    .nullish()
    .transform((url) => url ?? null),
  knowledgeBaseId: z
    .string()
    .nullish()
    .transform((id) => id ?? null),
  refreshCadence: z.enum(["off", "daily", "weekly", "monthly"]).default("off"),
  crawlRoot: z
    .string()
    .nullish()
    .transform((root) => root ?? null),
  question: z
    .string()
    .nullish()
    .transform((question) => question ?? null),
  answer: z
    .string()
    .nullish()
    .transform((answer) => answer ?? null),
  /** Unanswered questions attributed to this source. */
  gapCount: z.number().int().default(0),
  /** Other sources that contradict this one. Always 0 or 2+. */
  conflictCount: z.number().int().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Source = z.infer<typeof sourceSchema>;

export const sourceDetailSchema = sourceSchema.extend({
  /** The text of a text source; `null` for files and links. */
  text: z.string().nullable(),
});
export type SourceDetail = z.infer<typeof sourceDetailSchema>;

export const chunkPreviewSchema = z.object({
  id: z.string(),
  position: z.number().int(),
  content: z.string(),
  tokenCount: z.number().int(),
});
export type ChunkPreview = z.infer<typeof chunkPreviewSchema>;

export const sourceFileNameSchema = z
  .string()
  .trim()
  .min(1, { error: "The file needs a name." })
  .max(SOURCE_FILE_NAME_MAX_LENGTH, {
    error: `Use a file name under ${SOURCE_FILE_NAME_MAX_LENGTH} characters.`,
  })
  .refine((name) => sourceFileExtension(name) !== null, {
    error: "Use a PDF, Word, Markdown or text file.",
  });

/**
 * The upload request accepts any size up to the hard ceiling; the owner API
 * rejects files above the workspace's own limit before presigning.
 */
export const createSourceUploadSchema = z.object({
  name: sourceFileNameSchema,
  /** The knowledge base this file belongs to; defaults to the workspace's first KB. */
  knowledgeBaseId: z.string().uuid().optional(),
  size: z
    .number()
    .int()
    .positive({ error: "This file is empty." })
    .max(KNOWLEDGE_MAX_FILE_BYTES_MAX, {
      error: `Use a file under ${
        KNOWLEDGE_MAX_FILE_BYTES_MAX / (1024 * 1024)
      } MB.`,
    }),
});
export type CreateSourceUploadInput = z.infer<typeof createSourceUploadSchema>;

export const sourceUploadSchema = z.object({
  source: sourceSchema,
  uploadUrl: z.string(),
  /** Headers the browser must send with the PUT; they're part of the signature. */
  headers: z.record(z.string(), z.string()),
  /** Whether this upload replaces an existing file with the same name. */
  replaced: z.boolean(),
});
export type SourceUpload = z.infer<typeof sourceUploadSchema>;

export const sourceTitleSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the source a title." })
  .max(SOURCE_TITLE_MAX_LENGTH, {
    error: `Keep the title under ${SOURCE_TITLE_MAX_LENGTH} characters.`,
  });

/** The web address of a link source: http(s) only, bounded for storage. */
export const SOURCE_URL_MAX_LENGTH = 2048;
export const sourceUrlSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the source a link." })
  .max(SOURCE_URL_MAX_LENGTH, {
    error: `Use a link under ${SOURCE_URL_MAX_LENGTH} characters.`,
  })
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return (
          (url.protocol === "http:" || url.protocol === "https:") &&
          url.hostname.length > 0
        );
      } catch {
        return false;
      }
    },
    { error: "Use an http or https link." },
  )
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return !url.username && !url.password;
      } catch {
        return false;
      }
    },
    {
      error: "Links that include a username or password aren't supported.",
    },
  );

/**
 * A readable display name for a link source: the document's file name when the
 * path ends in one, otherwise the host and path. Always inside
 * `SOURCE_TITLE_MAX_LENGTH`, so the caller can create the source without a
 * separate length check.
 */
export function sourceNameFromUrl(value: string): string {
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, "");
  const segment = url.pathname.split("/").filter(Boolean).pop();
  const document =
    segment && /\.[a-z0-9]{1,5}$/i.test(segment) ? segment : null;
  let name: string;
  if (document) {
    name = document;
  } else {
    name = (url.pathname === "/" ? "" : url.pathname).replace(/\/+$/, "");
    name = name ? `${host}${name}` : host;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    decoded = name;
  }
  if (decoded.length <= SOURCE_TITLE_MAX_LENGTH) return decoded;
  return `${decoded.slice(0, SOURCE_TITLE_MAX_LENGTH - 1).trimEnd()}…`;
}

export const sourceTextSchema = z
  .string()
  .trim()
  .min(1, { error: "Write some text for the agent to learn from." })
  .max(TEXT_SOURCE_MAX_LENGTH, {
    error: `Keep the text under ${TEXT_SOURCE_MAX_LENGTH.toLocaleString("en-US")} characters.`,
  });

export const textSourceSchema = z.object({
  title: sourceTitleSchema,
  text: sourceTextSchema,
});
export type TextSourceInput = z.input<typeof textSourceSchema>;
export type TextSource = z.output<typeof textSourceSchema>;

/** Adding a link source: the URL is the whole input; the name is derived. */
export const linkSourceSchema = z.object({
  url: sourceUrlSchema,
  /** The knowledge base to add this link to; defaults to the first KB. */
  knowledgeBaseId: z.string().uuid().optional(),
});
export type LinkSourceInput = z.input<typeof linkSourceSchema>;

export const knowledgeBaseSchema = z.object({
  sources: z.array(sourceSchema),
  /** Generated from the knowledge base; empty while it has nothing ready. */
  suggestedQuestions: z.array(z.string()),
  /** Whether the agent has ingested knowledge to answer from (PRD AI-1). */
  hasKnowledge: z.boolean(),
  /** What new uploads and link generations may bring in (PRD K-3). */
  settings: knowledgeSettingsSchema,
});
export type KnowledgeBase = z.infer<typeof knowledgeBaseSchema>;
