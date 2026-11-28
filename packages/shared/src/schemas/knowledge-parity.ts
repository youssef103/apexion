import * as z from "zod";
import {
  sourceTitleSchema,
  sourceUrlSchema,
  TEXT_SOURCE_MAX_LENGTH,
} from "./source";

export const REFRESH_CADENCES = ["off", "daily", "weekly", "monthly"] as const;
export const refreshCadenceSchema = z.enum(REFRESH_CADENCES);
export type RefreshCadence = z.infer<typeof refreshCadenceSchema>;

export const CRAWL_MODES = ["exact", "path", "domain"] as const;
export const crawlModeSchema = z.enum(CRAWL_MODES);
export type CrawlMode = z.infer<typeof crawlModeSchema>;

export const GAP_STATUSES = ["needs_answers", "answered", "archived"] as const;
export const knowledgeGapStatusSchema = z.enum(GAP_STATUSES);
export type KnowledgeGapStatus = z.infer<typeof knowledgeGapStatusSchema>;

export const knowledgeBaseRecordSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  name: sourceTitleSchema,
  description: z.string().max(500).nullable(),
  suggestedQuestions: z.array(z.string()),
  /** Unanswered questions about this KB; drives the warning icon in the list. */
  gapCount: z.number().int().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type KnowledgeBaseRecord = z.infer<typeof knowledgeBaseRecordSchema>;

export const createKnowledgeBaseSchema = z.object({
  name: sourceTitleSchema,
  description: z.string().trim().max(500).optional(),
});
export type CreateKnowledgeBaseInput = z.infer<
  typeof createKnowledgeBaseSchema
>;

export const updateKnowledgeBaseSchema = z.object({
  id: z.string().uuid(),
  name: sourceTitleSchema.optional(),
  description: z.string().trim().max(500).nullable().optional(),
});
export type UpdateKnowledgeBaseInput = z.infer<
  typeof updateKnowledgeBaseSchema
>;

const kbId = z.string().uuid();
const sourceId = z.string().uuid();

export const faqSourceSchema = z.object({
  knowledgeBaseId: kbId,
  question: z.string().trim().min(1, { error: "Write a question." }).max(1000),
  answer: z
    .string()
    .trim()
    .min(1, { error: "Write an answer." })
    .max(TEXT_SOURCE_MAX_LENGTH),
});
export type FaqSourceInput = z.infer<typeof faqSourceSchema>;

export const updateFaqSourceSchema = faqSourceSchema.extend({ id: sourceId });

export const richTextSourceSchema = z.object({
  knowledgeBaseId: kbId,
  title: sourceTitleSchema,
  html: z
    .string()
    .min(1, { error: "Write some content." })
    .max(TEXT_SOURCE_MAX_LENGTH * 4),
});
export type RichTextSourceInput = z.infer<typeof richTextSourceSchema>;

export const updateRichTextSourceSchema = richTextSourceSchema.extend({
  id: sourceId,
});

export const tableSourceSchema = z.object({
  knowledgeBaseId: kbId,
  name: sourceTitleSchema,
  /** UTF-8 CSV including a header row. */
  csv: z.string().min(1, { error: "Upload a CSV file." }).max(2_000_000),
});
export type TableSourceInput = z.infer<typeof tableSourceSchema>;

export const crawlDiscoverSchema = z.object({
  url: sourceUrlSchema,
  mode: crawlModeSchema,
});
export type CrawlDiscoverInput = z.infer<typeof crawlDiscoverSchema>;

export const crawlTrainSchema = z.object({
  knowledgeBaseId: kbId,
  rootUrl: sourceUrlSchema,
  mode: crawlModeSchema,
  urls: z.array(sourceUrlSchema).min(1).max(100),
});
export type CrawlTrainInput = z.infer<typeof crawlTrainSchema>;

export const discoveredUrlSchema = z.object({
  url: z.string(),
  title: z.string().nullable(),
  selected: z.boolean(),
});
export type DiscoveredUrl = z.infer<typeof discoveredUrlSchema>;

export const setRefreshCadenceSchema = z.object({
  id: sourceId,
  cadence: refreshCadenceSchema,
});

export const bulkSourceActionSchema = z.object({
  knowledgeBaseId: kbId,
  ids: z.array(sourceId).min(1).max(100),
  action: z.enum(["refresh", "delete"]),
});
export type BulkSourceActionInput = z.infer<typeof bulkSourceActionSchema>;

export const retrievalTestSchema = z.object({
  knowledgeBaseIds: z.array(kbId).min(1).max(15),
  query: z.string().trim().min(1).max(4000),
});
export type RetrievalTestInput = z.infer<typeof retrievalTestSchema>;

export const retrievalHitSchema = z.object({
  sourceId: z.string(),
  sourceName: z.string(),
  chunkId: z.string(),
  content: z.string(),
  score: z.number(),
});
export const retrievalTestResultSchema = z.object({
  chunks: z.array(retrievalHitSchema),
  hasMatch: z.boolean(),
});
export type RetrievalTestResult = z.infer<typeof retrievalTestResultSchema>;

export const knowledgeGapRecordSchema = z.object({
  id: z.string().uuid(),
  question: z.string(),
  status: knowledgeGapStatusSchema,
  occurrences: z.number().int(),
  createdAt: z.string(),
});
export type KnowledgeGapRecord = z.infer<typeof knowledgeGapRecordSchema>;

export const updateKnowledgeGapSchema = z.object({
  id: sourceId,
  status: knowledgeGapStatusSchema,
});

export const editKnowledgeGapSchema = z.object({
  id: sourceId,
  question: z
    .string()
    .trim()
    .min(1, { error: "Write the question." })
    .max(2000),
});
export type EditKnowledgeGapInput = z.infer<typeof editKnowledgeGapSchema>;

export const sourceCitationSchema = z.object({
  sourceId: z.string(),
  sourceName: z.string(),
  chunkId: z.string().nullable(),
});
export type SourceCitation = z.infer<typeof sourceCitationSchema>;

export const connectorStatusSchema = z.object({
  provider: z.enum(["google_drive", "google_sheets"]),
  connected: z.boolean(),
  accountEmail: z.string().nullable(),
  needsReconsent: z.boolean(),
});
export type ConnectorStatus = z.infer<typeof connectorStatusSchema>;

export const knowledgeDriveImportSchema = z.object({
  knowledgeBaseId: kbId,
  fileIds: z.array(z.string().min(1)).min(1).max(50),
});

export const knowledgeSheetsImportSchema = z.object({
  knowledgeBaseId: kbId,
  spreadsheetId: z.string().min(1),
  range: z.string().trim().max(200).optional(),
  name: sourceTitleSchema,
});

export type KnowledgeSheetsImportInput = z.infer<
  typeof knowledgeSheetsImportSchema
>;
