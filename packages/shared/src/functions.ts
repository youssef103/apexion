import * as z from "zod";
import {
  crawlModeSchema,
  discoveredUrlSchema,
} from "./schemas/knowledge-parity.ts";
import { sourceUrlSchema } from "./schemas/source.ts";
import { workflowNodeSchema } from "./schemas/workflows.ts";

/**
 * HTTP routes of the jobs service. The web app authenticates requests with
 * `Authorization: Bearer ${FUNCTIONS_SECRET}`.
 */
export const FUNCTION_ROUTES = {
  ingestText: "/ingest/text",
  ingestLink: "/ingest/link",
  ingestSource: "/ingest/source",
  crawlDiscover: "/crawl/discover",
  suggestedQuestions: "/suggested-questions",
  sourceUploadedTrigger: "/triggers/source-uploaded",
  autoCloseTrigger: "/triggers/auto-close",
  bulkJob: "/bulk-jobs/process",
  bulkJobTrigger: "/triggers/bulk-jobs",
  workflow: "/workflows/process",
  workflowStepTest: "/workflows/test-step",
  workflowTrigger: "/triggers/workflows",
  mailboxTrigger: "/triggers/mailboxes",
  socialTrigger: "/triggers/social",
  affiliatesTrigger: "/triggers/affiliates",
  emailDispatchTrigger: "/triggers/email-dispatch",
  auditLogCleanupTrigger: "/triggers/audit-log-cleanup",
} as const;

/** Web-app endpoint the audit-log cleanup schedule wakes (drops events past retention). */
export const AUDIT_LOG_CLEANUP_TICK_PATH = "/api/internal/audit-logs/cleanup/tick";

/** Web-app endpoint the affiliates schedule wakes (approves held commissions). */
export const AFFILIATES_TICK_PATH = "/api/internal/affiliates/tick";

/**
 * Web-app endpoint the email-dispatch schedule wakes: batch, RSS, Smart Send,
 * A/B and automatic resend-to-unopened sends of campaigns the owner activated.
 */
export const EMAIL_DISPATCH_TICK_PATH = "/api/internal/emails/dispatch/tick";

export const bulkJobRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  jobId: z.string().uuid(),
});
export type BulkJobRequest = z.infer<typeof bulkJobRequestSchema>;

/** Web-to-function kick-off for workflows; the worker claims jobs from Postgres. */
export const workflowRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  runId: z.string().uuid().optional(),
});
export type WorkflowRequest = z.infer<typeof workflowRequestSchema>;

export const workflowStepTestRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  node: workflowNodeSchema,
  input: z.record(z.string(), z.unknown()).default({}),
});
export type WorkflowStepTestRequest = z.infer<
  typeof workflowStepTestRequestSchema
>;

export const workflowStepTestResponseSchema = z.object({
  status: z.number().int().min(100).max(599),
  headers: z.record(z.string(), z.string()),
  body: z.string().max(16_384),
  contentType: z.string().nullable(),
});
export type WorkflowStepTestResponse = z.infer<
  typeof workflowStepTestResponseSchema
>;

export const textIngestRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  sourceId: z.string().uuid(),
});
export type TextIngestRequest = z.infer<typeof textIngestRequestSchema>;

export const sourceIngestRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  sourceId: z.string().uuid(),
});
export type SourceIngestRequest = z.infer<typeof sourceIngestRequestSchema>;

export const crawlDiscoverRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  url: sourceUrlSchema,
  mode: crawlModeSchema,
  maxPages: z.number().int().min(1).max(100).default(100),
});
export type CrawlDiscoverRequest = z.infer<typeof crawlDiscoverRequestSchema>;

export const crawlDiscoverResponseSchema = z.object({
  urls: z.array(discoveredUrlSchema.omit({ selected: true })).max(100),
});
export type CrawlDiscoverResponse = z.infer<typeof crawlDiscoverResponseSchema>;

export const linkIngestRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  sourceId: z.string().uuid(),
});
export type LinkIngestRequest = z.infer<typeof linkIngestRequestSchema>;

export const suggestedQuestionsRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  baseId: z.string().uuid().optional(),
});
export type SuggestedQuestionsRequest = z.infer<
  typeof suggestedQuestionsRequestSchema
>;

/** Neon's trigger envelope (version 1). */
export const triggerEnvelopeSchema = z.object({
  version: z.literal(1),
  invocation_id: z.string(),
  trigger: z.object({ type: z.string(), id: z.string(), name: z.string() }),
  data: z.record(z.string(), z.unknown()),
});
export type TriggerEnvelope = z.infer<typeof triggerEnvelopeSchema>;

export const storageObjectCreatedDataSchema = z.object({
  bucket_name: z.string(),
  object_key: z.string(),
});
