import {
  advanceBulkJob,
  applyBulkJobAction,
  claimBulkJob,
  getBulkJob,
  getBulkJobRecord,
  listQueuedBulkJobs,
  recordBulkJobResults,
  type CrmBulkJobRecord,
} from "@systemcraft/db";
import { bulkJobRequestSchema } from "@systemcraft/shared";
import { errorMessage } from "./log";
import { publishWorkspaceEvent } from "./realtime";

const BATCH_SIZE = 20;
const MAX_REVISIONS = 10;

function toEventJob(record: CrmBulkJobRecord) {
  return {
    id: record.id,
    action: record.action,
    status: record.status,
    total: record.total,
    processed: record.processed,
    succeeded: record.succeeded,
    failed: record.failed,
    error: record.error,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
  };
}

/** Resumes every queued job; Neon invokes this on a schedule. */
export async function sweepBulkJobs(): Promise<{ claimed: number }> {
  const queued = await listQueuedBulkJobs(BATCH_SIZE);
  let claimed = 0;
  for (const { workspaceId, id } of queued) {
    if (await processBulkJob(workspaceId, id)) claimed += 1;
  }
  return { claimed };
}

/** Claims and advances one job. Safe to call twice for the same job. */
export async function processBulkJob(
  workspaceId: string,
  jobId: string,
): Promise<boolean> {
  const initial = await getBulkJobRecord(workspaceId, jobId);
  if (
    !initial ||
    initial.status === "completed" ||
    initial.status === "failed"
  ) {
    return false;
  }

  let revision = initial.revision;
  for (let attempt = 0; attempt < MAX_REVISIONS; attempt += 1) {
    const job = await claimBulkJob(workspaceId, jobId, revision);
    if (!job) return false;
    revision = job.revision;

    const detail = await getBulkJob(workspaceId, jobId);
    const recorded = new Map(
      (detail?.results ?? []).map((result) => [
        result.targetId,
        result.success,
      ]),
    );
    const pending = job.targetIds.slice(
      job.processed,
      job.processed + BATCH_SIZE,
    );
    const results: Array<{
      targetId: string;
      success: boolean;
      message: string | null;
    }> = [];
    for (const targetId of pending) {
      const previous = recorded.get(targetId);
      if (previous !== undefined) {
        results.push({ targetId, success: previous, message: null });
        continue;
      }
      try {
        await applyBulkJobAction(
          workspaceId,
          job.action,
          targetId,
          (job.payload ?? {}) as Record<string, unknown>,
          job.actorId,
        );
        results.push({ targetId, success: true, message: null });
      } catch (error) {
        results.push({
          targetId,
          success: false,
          message: errorMessage(error).slice(0, 300),
        });
      }
    }

    if (results.length > 0) {
      await recordBulkJobResults(workspaceId, jobId, results);
    }
    const succeeded = results.filter((result) => result.success).length;
    const done = job.processed + results.length >= job.total;
    const advanced = await advanceBulkJob(workspaceId, jobId, revision, {
      processed: job.processed + results.length,
      succeeded: job.succeeded + succeeded,
      failed: job.failed + (results.length - succeeded),
      status: done ? "completed" : "running",
      error: done ? null : undefined,
      completedAt: done ? new Date().toISOString() : null,
    });
    if (!advanced) continue;

    await publishWorkspaceEvent(workspaceId, {
      type: "job.updated",
      job: toEventJob(advanced),
    });
    if (advanced.status === "completed") return true;
    revision = advanced.revision;
  }
  return false;
}

/** Parses the web-to-function request; validation is owned by the shared schema. */
export function parseBulkJobRequest(data: unknown) {
  return bulkJobRequestSchema.safeParse(data);
}
