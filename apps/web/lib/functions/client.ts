import "server-only";
import {
  FUNCTION_ROUTES,
  crawlDiscoverResponseSchema,
  type BulkJobRequest,
  type CrawlDiscoverRequest,
  type CrawlDiscoverResponse,
  type LinkIngestRequest,
  type SourceIngestRequest,
  type SuggestedQuestionsRequest,
  type TextIngestRequest,
  type WorkflowRequest,
  type WorkflowStepTestRequest,
} from "@systemcraft/shared";
import { env } from "@/platform/config/env";

const FUNCTION_TIMEOUT_MS = 10_000;

async function postJobRequest(
  route: (typeof FUNCTION_ROUTES)[
    | "ingestText"
    | "ingestLink"
    | "ingestSource"
    | "crawlDiscover"
    | "suggestedQuestions"
    | "bulkJob"
    | "workflow"
    | "workflowStepTest"],
  body:
    | CrawlDiscoverRequest
    | TextIngestRequest
    | SourceIngestRequest
    | LinkIngestRequest
    | SuggestedQuestionsRequest
    | BulkJobRequest
    | WorkflowRequest
    | WorkflowStepTestRequest,
  timeoutMs = FUNCTION_TIMEOUT_MS,
): Promise<Response | null> {
  const baseUrl = env.FUNCTIONS_URL;
  const secret = env.FUNCTIONS_SECRET;
  if (!baseUrl || !secret) {
    console.error(
      `Can't call ${route}: FUNCTIONS_URL or FUNCTIONS_SECRET is unset`,
    );
    return null;
  }
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}${route}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return response;
    console.error(`Function call ${route} failed with ${response.status}`);
  } catch (error) {
    console.error(
      `Function call ${route} failed:`,
      error instanceof Error ? error.message : error,
    );
  }
  return null;
}

async function callFunction(
  route: Parameters<typeof postJobRequest>[0],
  body: Parameters<typeof postJobRequest>[1],
): Promise<boolean> {
  const response = await postJobRequest(route, body);
  await response?.body?.cancel();
  return response !== null;
}

export function requestTextIngest(
  workspaceId: string,
  sourceId: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.ingestText, { workspaceId, sourceId });
}

/** Asks the function to fetch the source's own URL; never sends the URL itself. */
export function requestLinkIngest(
  workspaceId: string,
  sourceId: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.ingestLink, { workspaceId, sourceId });
}

export function requestSuggestedQuestions(
  workspaceId: string,
  baseId?: string,
): Promise<boolean> {
  if (baseId) {
    return postJobRequest(
      FUNCTION_ROUTES.suggestedQuestions,
      { workspaceId, baseId },
      55_000,
    ).then(async (response) => {
      await response?.body?.cancel();
      return response !== null;
    });
  }
  return callFunction(FUNCTION_ROUTES.suggestedQuestions, { workspaceId });
}

export function requestSourceIngest(
  workspaceId: string,
  sourceId: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.ingestSource, { workspaceId, sourceId });
}

/** Discovers pages through the function's SSRF-protected fetcher. */
export async function requestCrawlDiscovery(
  workspaceId: string,
  url: string,
  mode: CrawlDiscoverRequest["mode"],
  maxPages = 100,
): Promise<CrawlDiscoverResponse["urls"]> {
  const response = await postJobRequest(
    FUNCTION_ROUTES.crawlDiscover,
    { workspaceId, url, mode, maxPages },
    30_000,
  );
  if (!response) return [];
  try {
    const result = crawlDiscoverResponseSchema.safeParse(await response.json());
    if (result.success) return result.data.urls;
    console.error("Jobs service returned an invalid crawl discovery response");
  } catch {
    console.error("Could not read the jobs service crawl discovery response");
  }
  return [];
}

/** Asks the jobs function to process a queued CRM bulk job. */
export function requestBulkJob(
  workspaceId: string,
  jobId: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.bulkJob, { workspaceId, jobId });
}

/** Kicks the workflow worker after a trigger has queued a job. */
export function requestWorkflow(
  workspaceId: string,
  runId?: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.workflow, {
    workspaceId,
    ...(runId ? { runId } : {}),
  });
}

export async function requestWorkflowStepTest(
  input: WorkflowStepTestRequest,
): Promise<Response | null> {
  return postJobRequest(FUNCTION_ROUTES.workflowStepTest, input);
}
