import * as z from "zod";
import { SOURCE_FILE_EXTENSIONS } from "../source-file-types.ts";

/** Document types a workspace can ingest: uploads and direct document links. */
export const KNOWLEDGE_FILE_TYPES = SOURCE_FILE_EXTENSIONS;
export type KnowledgeFileType = (typeof KNOWLEDGE_FILE_TYPES)[number];
export const knowledgeFileTypeSchema = z.enum(KNOWLEDGE_FILE_TYPES);

/** PRD L-3 today; the per-workspace default. */
export const KNOWLEDGE_MAX_FILE_BYTES_DEFAULT = 10 * 1024 * 1024;
/** Hard ceiling no workspace can exceed. */
export const KNOWLEDGE_MAX_FILE_BYTES_MAX = 20 * 1024 * 1024;

export const knowledgeSettingsSchema = z.object({
  maxFileBytes: z
    .number()
    .int({ error: "The file size limit must be a whole number of bytes." })
    .positive({ error: "The file size limit must be positive." })
    .max(KNOWLEDGE_MAX_FILE_BYTES_MAX, {
      error: `The file size limit can be at most ${
        KNOWLEDGE_MAX_FILE_BYTES_MAX / (1024 * 1024)
      } MB.`,
    }),
  /**
   * The document types the workspace accepts. An empty list disables document
   * files while website sources keep working.
   */
  enabledTypes: z.array(knowledgeFileTypeSchema),
});
export type KnowledgeSettings = z.infer<typeof knowledgeSettingsSchema>;
export type KnowledgeSettingsInput = z.input<typeof knowledgeSettingsSchema>;
