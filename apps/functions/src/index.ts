import { createHash, timingSafeEqual } from "node:crypto";
import {
  getSource,
  getSourceIngestState,
  listSourcesDueForRefresh,
  markRefreshScheduled,
  type RefreshCadenceValue,
} from "@systemcraft/db";
import {
  FUNCTION_ROUTES,
  crawlDiscoverRequestSchema,
  type CrawlDiscoverResponse,
  linkIngestRequestSchema,
  parseSourceStorageKey,
  sourceIngestRequestSchema,
  storageObjectCreatedDataSchema,
  suggestedQuestionsRequestSchema,
  textIngestRequestSchema,
  triggerEnvelopeSchema,
  workflowRequestSchema,
  workflowStepTestRequestSchema,
  MAILBOX_TICK_PATH,
  SOCIAL_TICK_PATH,
  AFFILIATES_TICK_PATH,
  EMAIL_DISPATCH_TICK_PATH,
  AUDIT_LOG_CLEANUP_TICK_PATH,
} from "@systemcraft/shared";
import { waitUntil } from "@neon/functions";
import { closeIdleConversations } from "./auto-close";
import {
  parseBulkJobRequest,
  processBulkJob,
  sweepBulkJobs,
} from "./bulk-jobs";
import { checkEnvOnce, uploadsBucket } from "./env";
import { discoverCrawlUrls } from "./crawl";
import { fetchUrl } from "./fetch-url";
import { decodeHtml } from "./html-text";
import { ingestSource } from "./ingest";
import { logError, logInfo } from "./log";
import { failStaleSources, regenerateAfterSweep } from "./stale-sources";
import { deleteUpload, headUpload } from "./storage";
import { regenerateSuggestedQuestions } from "./suggested-questions";
import { processWorkflowJobs, reapStalledWorkflowRuns } from "./workflows";
import { enqueueBirthdayWorkflows } from "./workflow-birthdays";
import { enqueueDatedWorkflows } from "./workflow-dated-triggers";

// Neon strips client-sent X-Neon-* headers at the edge, so this proves a trigger call.
const TRIGGER_HEADER = "X-Neon-Trigger-Invocation-Id";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function hasSecret(request: Request): boolean {
  const secret = process.env["FUNCTIONS_SECRET"];
  const header = request.headers.get("Authorization");
  if (!secret || !header) return false;
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

function isTrigger(request: Request): boolean {
  return Boolean(request.headers.get(TRIGGER_HEADER)) || hasSecret(request);
}

function status(code: number, body: Record<string, unknown> = {}): Response {
  return Response.json(body, { status: code });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** Runs past the response, logging instead of throwing. */
function inBackground(
  route: string,
  fields: Record<string, string>,
  work: () => Promise<unknown>,
): void {
  waitUntil(work().catch((error: unknown) => logError(route, fields, error)));
}

async function handleSourceUploaded(request: Request): Promise<Response> {
  const envelope = triggerEnvelopeSchema.safeParse(await readJson(request));
  if (!envelope.success) return status(400, { error: "invalid_body" });
  const data = storageObjectCreatedDataSchema.safeParse(envelope.data.data);
  if (!data.success) return status(400, { error: "invalid_body" });
  const { bucket_name: bucket, object_key: key } = data.data;
  const invocationId = envelope.data.invocation_id;

  const parsed = parseSourceStorageKey(key);
  if (bucket !== uploadsBucket() || !parsed) {
    logInfo("source_uploaded.ignored", {
      invocationId,
      reason: "not_a_source",
    });
    return status(202, { ignored: true });
  }
  const { workspaceId, sourceId } = parsed;

  const source = await getSource(workspaceId, sourceId);
  if (!source || source.kind !== "file" || source.storageKey !== key) {
    // The row is always created before the presign, so this object belongs to
    // a deleted source: an upload that landed after the delete.
    await deleteUpload(key);
    logInfo("source_uploaded.orphan_deleted", {
      invocationId,
      workspaceId,
      sourceId,
    });
    return status(202, { ignored: true });
  }

  inBackground(
    "source_uploaded",
    { invocationId, workspaceId, sourceId },
    async () => {
      const [head, state] = await Promise.all([
        headUpload(key),
        getSourceIngestState(workspaceId, sourceId),
      ]);
      if (!head || !state) {
        logInfo("source_uploaded.ignored", {
          invocationId,
          workspaceId,
          sourceId,
          reason: head ? "source_gone" : "object_missing",
        });
        return;
      }
      if (
        state.status === "ready" &&
        state.error === null &&
        head.etag &&
        state.ingestedEtag === head.etag
      ) {
        logInfo("source_uploaded.duplicate", {
          invocationId,
          workspaceId,
          sourceId,
        });
        return;
      }
      await ingestSource(workspaceId, sourceId);
    },
  );
  return status(202, { accepted: true });
}

async function handleSourceIngest(request: Request): Promise<Response> {
  const body = sourceIngestRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  const { workspaceId, sourceId } = body.data;
  const source = await getSource(workspaceId, sourceId);
  if (!source) return status(404, { error: "source_not_found" });
  inBackground("ingest_source", { workspaceId, sourceId }, () =>
    ingestSource(workspaceId, sourceId),
  );
  return status(202, { accepted: true });
}

async function handleCrawlDiscover(request: Request): Promise<Response> {
  const body = crawlDiscoverRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  const { url, mode, maxPages } = body.data;
  const urls = await discoverCrawlUrls(url, mode, maxPages, async (pageUrl) => {
    const fetched = await fetchUrl(pageUrl, { maxBytes: 2_000_000 });
    return {
      body: decodeHtml(fetched.bytes, fetched.contentType),
      finalUrl: pageUrl,
    };
  });
  return Response.json({ urls } satisfies CrawlDiscoverResponse);
}

async function handleIngestText(request: Request): Promise<Response> {
  const body = textIngestRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  const { workspaceId, sourceId } = body.data;
  const source = await getSource(workspaceId, sourceId);
  if (!source || source.kind !== "text") {
    return status(404, { error: "source_not_found" });
  }
  inBackground("ingest_text", { workspaceId, sourceId }, () =>
    ingestSource(workspaceId, sourceId),
  );
  return status(202, { accepted: true });
}

async function handleIngestLink(request: Request): Promise<Response> {
  const body = linkIngestRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  const { workspaceId, sourceId } = body.data;
  const source = await getSource(workspaceId, sourceId);
  if (!source || source.kind !== "link") {
    return status(404, { error: "source_not_found" });
  }
  inBackground("ingest_link", { workspaceId, sourceId }, () =>
    ingestSource(workspaceId, sourceId),
  );
  return status(202, { accepted: true });
}

async function handleSuggestedQuestions(request: Request): Promise<Response> {
  const body = suggestedQuestionsRequestSchema.safeParse(
    await readJson(request),
  );
  if (!body.success) return status(400, { error: "invalid_body" });
  const { workspaceId, baseId } = body.data;
  if (baseId) {
    try {
      await regenerateSuggestedQuestions(workspaceId, baseId);
      return status(200, { accepted: true });
    } catch (error) {
      console.error("Scoped suggested questions failed", error);
      return status(500, { error: "suggested_questions_failed" });
    }
  }
  inBackground("suggested_questions", { workspaceId }, () =>
    regenerateSuggestedQuestions(workspaceId),
  );
  return status(202, { accepted: true });
}

async function handleBulkJob(request: Request): Promise<Response> {
  const body = parseBulkJobRequest(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  inBackground(
    "bulk_job",
    { workspaceId: body.data.workspaceId, jobId: body.data.jobId },
    () => processBulkJob(body.data.workspaceId, body.data.jobId),
  );
  return status(202, { accepted: true });
}

async function handleWorkflow(request: Request): Promise<Response> {
  const body = workflowRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  inBackground("workflow", { workspaceId: body.data.workspaceId }, () =>
    processWorkflowJobs(),
  );
  return status(202, { accepted: true });
}

async function handleWorkflowStepTest(request: Request): Promise<Response> {
  const body = workflowStepTestRequestSchema.safeParse(await readJson(request));
  if (!body.success) return status(400, { error: "invalid_body" });
  const { node, input } = body.data;
  if (node.type !== "action" || !["webhook", "customWebhook"].includes(node.kind)) {
    return status(400, { error: "unsupported_step" });
  }
  const config = node.config;
  const url = typeof config["url"] === "string" ? config["url"] : "";
  const method = typeof config["method"] === "string" ? config["method"] : "POST";
  const headers: Record<string, string> = {};
  let requestUrl = url;
  try {
    const parsedUrl = new URL(url);
    if (Array.isArray(config["queryParams"])) {
      for (const item of config["queryParams"]) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        if (typeof row["key"] === "string" && typeof row["value"] === "string") {
          parsedUrl.searchParams.append(row["key"], row["value"]);
        }
      }
    }
    requestUrl = parsedUrl.toString();
  } catch {
    // fetchUrl returns the same readable invalid-URL error as a real step.
  }
  if (Array.isArray(config["headers"])) {
    for (const item of config["headers"]) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (typeof row["key"] === "string" && typeof row["value"] === "string") {
        headers[row["key"]] = row["value"];
      }
    }
  }
  const configuredBody = typeof config["body"] === "string" ? config["body"] : "";
  const response = await fetchUrl(requestUrl, {
    method: method as Parameters<typeof fetchUrl>[1]["method"],
    headers,
    ...(["GET", "HEAD"].includes(method.toUpperCase())
      ? {}
      : { body: configuredBody || JSON.stringify(input) }),
    maxBytes: 16_384,
    timeoutMs: 20_000,
    allowErrorStatus: true,
  });
  return Response.json({
    status: response.status,
    headers: response.headers,
    body: new TextDecoder().decode(response.bytes),
    contentType: response.contentType,
  });
}

async function handleWorkflowSchedule(): Promise<Response> {
  inBackground("workflow_schedule", {}, async () => {
    // Daily trigger scan first, so the sweep below picks the jobs up at once.
    try {
      const birthdays = await enqueueBirthdayWorkflows();
      if (birthdays.scanned) logInfo("workflows.birthdays", birthdays);
    } catch (error) {
      logError("workflows.birthdays", {}, error);
    }
    try {
      const dated = await enqueueDatedWorkflows();
      if (dated.scanned.length > 0) {
        logInfo("workflows.dated", {
          scanned: dated.scanned.join(","),
          enqueued: dated.enqueued,
        });
      }
      if (dated.failed.length > 0) {
        logError(
          "workflows.dated",
          { failed: dated.failed.join(",") },
          new Error(
            "A date trigger scan failed and will retry on the next tick.",
          ),
        );
      }
    } catch (error) {
      logError("workflows.dated", {}, error);
    }
    const stalled = await reapStalledWorkflowRuns();
    const result = await processWorkflowJobs();
    logInfo("workflows.sweep", { ...result, stalled });
  });
  return status(202, { accepted: true });
}

async function handleSchedule(): Promise<Response> {
  const closed = await closeIdleConversations();
  logInfo("auto_close.done", { closed });
  const { failed, workspaceIds } = await failStaleSources();
  logInfo("stale_sources.done", { failed });
  if (workspaceIds.length > 0) {
    inBackground("stale_sources", {}, () => regenerateAfterSweep(workspaceIds));
  }
  const due = await listSourcesDueForRefresh();
  for (const item of due) {
    inBackground(
      "auto_refresh",
      { workspaceId: item.workspaceId },
      async () => {
        await ingestSource(item.workspaceId, item.sourceId);
        await markRefreshScheduled(
          item.workspaceId,
          item.sourceId,
          item.cadence as RefreshCadenceValue,
        );
      },
    );
  }
  return status(200, { closed, staleSources: failed, refreshed: due.length });
}

async function handleMailboxSchedule(): Promise<Response> {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  const secret = process.env["FUNCTIONS_SECRET"];
  if (!origin || !secret) return status(503, { error: "not_configured" });
  inBackground("mailbox_schedule", {}, async () => {
    const response = await fetch(new URL(MAILBOX_TICK_PATH, origin), {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      redirect: "error",
      signal: AbortSignal.timeout(55_000),
    });
    logInfo("mailboxes.tick", { status: response.status });
  });
  return status(202, { accepted: true });
}

/**
 * Forwards a schedule trigger to one of the web app's /api/internal/* tick
 * routes, signed with FUNCTIONS_SECRET, and answers 202 straight away.
 */
function forwardTick(name: string, path: string, logKey: string): Response {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  const secret = process.env["FUNCTIONS_SECRET"];
  if (!origin || !secret) return status(503, { error: "not_configured" });
  inBackground(name, {}, async () => {
    const response = await fetch(new URL(path, origin), {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      redirect: "error",
      signal: AbortSignal.timeout(55_000),
    });
    logInfo(logKey, { status: response.status });
  });
  return status(202, { accepted: true });
}

async function handleSocialSchedule(): Promise<Response> {
  return forwardTick("social_schedule", SOCIAL_TICK_PATH, "social.tick");
}

async function handleAffiliatesSchedule(): Promise<Response> {
  return forwardTick("affiliates_schedule", AFFILIATES_TICK_PATH, "affiliates.tick");
}

async function handleAuditLogCleanupSchedule(): Promise<Response> {
  return forwardTick("audit_log_cleanup_schedule", AUDIT_LOG_CLEANUP_TICK_PATH, "audit_log_cleanup.tick");
}

async function handleEmailDispatchSchedule(): Promise<Response> {
  return forwardTick("email_dispatch_schedule", EMAIL_DISPATCH_TICK_PATH, "email_dispatch.tick");
}

async function handleBulkJobSchedule(): Promise<Response> {
  inBackground("bulk_jobs_schedule", {}, async () => {
    const bulk = await sweepBulkJobs();
    logInfo("bulk_jobs.done", bulk);
  });
  return status(202, { accepted: true });
}

type Route = (typeof FUNCTION_ROUTES)[keyof typeof FUNCTION_ROUTES];

function isRoute(pathname: string): pathname is Route {
  return (Object.values(FUNCTION_ROUTES) as string[]).includes(pathname);
}

async function route(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!isRoute(pathname)) return status(404, { error: "not_found" });
  if (request.method !== "POST")
    return status(405, { error: "method_not_allowed" });

  switch (pathname) {
    case FUNCTION_ROUTES.ingestText:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleIngestText(request);
    case FUNCTION_ROUTES.ingestLink:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleIngestLink(request);
    case FUNCTION_ROUTES.ingestSource:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleSourceIngest(request);
    case FUNCTION_ROUTES.crawlDiscover:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleCrawlDiscover(request);
    case FUNCTION_ROUTES.suggestedQuestions:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleSuggestedQuestions(request);
    case FUNCTION_ROUTES.sourceUploadedTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleSourceUploaded(request);
    case FUNCTION_ROUTES.autoCloseTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleSchedule();
    case FUNCTION_ROUTES.bulkJob:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleBulkJob(request);
    case FUNCTION_ROUTES.bulkJobTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleBulkJobSchedule();
    case FUNCTION_ROUTES.workflow:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleWorkflow(request);
    case FUNCTION_ROUTES.workflowStepTest:
      if (!hasSecret(request)) return status(401, { error: "unauthorized" });
      return handleWorkflowStepTest(request);
    case FUNCTION_ROUTES.workflowTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleWorkflowSchedule();
    case FUNCTION_ROUTES.mailboxTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleMailboxSchedule();
    case FUNCTION_ROUTES.socialTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleSocialSchedule();
    case FUNCTION_ROUTES.affiliatesTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleAffiliatesSchedule();
    case FUNCTION_ROUTES.emailDispatchTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleEmailDispatchSchedule();
    case FUNCTION_ROUTES.auditLogCleanupTrigger:
      if (!isTrigger(request)) return status(401, { error: "unauthorized" });
      return handleAuditLogCleanupSchedule();
    default: {
      const unreachable: never = pathname;
      return status(404, { error: "not_found", path: String(unreachable) });
    }
  }
}

const handler = {
  async fetch(request: Request): Promise<Response> {
    checkEnvOnce();
    try {
      return await route(request);
    } catch (error) {
      logError(new URL(request.url).pathname, {}, error);
      return status(500, { error: "internal_error" });
    }
  },
};

export default handler;
