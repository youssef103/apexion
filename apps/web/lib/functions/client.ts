import "server-only";
import {
  FUNCTION_ROUTES,
  type BulkJobRequest,
  type CrawlDiscoverRequest,
  type LinkIngestRequest,
  type SourceIngestRequest,
  type SuggestedQuestionsRequest,
  type TextIngestRequest,
  type WorkflowRequest,
} from "@systemcraft/shared";

const FUNCTION_TIMEOUT_MS = 10_000;

/** Calls a route of the `jobs` Neon Function. Never throws; `false` on any failure. */
async function callFunction(
  route: (typeof FUNCTION_ROUTES)[
    | "ingestText"
    | "ingestLink"
    | "ingestSource"
    | "crawlDiscover"
    | "suggestedQuestions"
    | "bulkJob"
    | "workflow"],
  body:
    | TextIngestRequest
    | SourceIngestRequest
    | LinkIngestRequest
    | CrawlDiscoverRequest
    | SuggestedQuestionsRequest
    | BulkJobRequest
    | WorkflowRequest,
): Promise<boolean> {
  const baseUrl = process.env["FUNCTIONS_URL"];
  const secret = process.env["FUNCTIONS_SECRET"];
  if (!baseUrl || !secret) {
    console.error(
      `Can't call ${route}: FUNCTIONS_URL or FUNCTIONS_SECRET is unset`,
    );
    return false;
  }
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}${route}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FUNCTION_TIMEOUT_MS),
    });
    if (response.ok) return true;
    console.error(`Function call ${route} failed with ${response.status}`);
  } catch (error) {
    console.error(
      `Function call ${route} failed:`,
      error instanceof Error ? error.message : error,
    );
  }
  return false;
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
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.suggestedQuestions, { workspaceId });
}

export function requestSourceIngest(
  workspaceId: string,
  sourceId: string,
): Promise<boolean> {
  return callFunction(FUNCTION_ROUTES.ingestSource, { workspaceId, sourceId });
}

type DiscoveredUrl = { url: string; title: string | null };

/** Discovers pages through the function's SSRF-protected fetcher. */
export async function requestCrawlDiscovery(
  workspaceId: string,
  url: string,
  mode: "exact" | "path" | "domain",
  maxPages = 100,
): Promise<DiscoveredUrl[]> {
  const baseUrl = process.env["FUNCTIONS_URL"];
  const secret = process.env["FUNCTIONS_SECRET"];
  if (!baseUrl || !secret) return [];
  try {
    const response = await fetch(
      `${baseUrl.replace(/\/$/, "")}${FUNCTION_ROUTES.crawlDiscover}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ workspaceId, url, mode, maxPages }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!response.ok) return [];
    const data: unknown = await response.json();
    if (
      typeof data !== "object" ||
      data === null ||
      !("urls" in data) ||
      !Array.isArray(data.urls)
    ) {
      return [];
    }
    return data.urls.filter(
      (item): item is DiscoveredUrl =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as DiscoveredUrl).url === "string",
    );
  } catch {
    return [];
  }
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
