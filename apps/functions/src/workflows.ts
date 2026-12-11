import { Temporal } from "temporal-polyfill";
import {
  advance,
  findNode,
  initialContext,
  triggerNodeFor,
  visitCount,
  waitDurationMs,
  WORKFLOW_MAX_RUN_MS,
  WORKFLOW_LOG_DURATION_MAX_MS,
  WORKFLOW_STEP_TIMEOUT,
  type WorkflowDocument,
  type WorkflowExecutionContext,
} from "@systemcraft/shared";
import {
  claimWorkflowJobs,
  completeWorkflowJob,
  createEnrollment,
  createLog,
  createRun,
  enqueueWorkflowJob,
  failWorkflowJob,
  finishWorkflowStep,
  getRun,
  getStepResult,
  getPublishedWorkflow,
  type PublishedWorkflow,
  listStalledWorkflowRuns,
  nextQueuedWorkflowJobAt,
  recordStepResult,
  setEnrollmentStatus,
  isWorkflowRunFinished,
  updateRun,
  WORKFLOW_JOB_MAX_ATTEMPTS,
  type WorkflowJobRecord,
  type WorkflowJobInsert,
  type WorkflowRunCreate,
  type WorkflowRunRecord,
} from "@systemcraft/db";
import { applyWorkflowAction, resolveContactKey } from "./workflow-actions.ts";
import { errorMessage } from "./log.ts";
import {
  errorDetails,
  PermanentStepError,
  StepTimeoutError,
  withTimeout,
} from "./step-errors.ts";

/** Jobs claimed and run together per batch. */
const BATCH = 4;

const lastStepEvent = new Map<string, number>();
const STEP_EVENT_MIN_GAP_MS = 400;

/**
 * Tells open builders that a step changed so they re-read run status instead
 * of polling. Fire and forget: a slow or missing realtime server never delays
 * the worker, and a skipped event is covered by the builder's safety refresh.
 */
function announceStep(workspaceId: string, workflowId: string): void {
  if (!process.env["REALTIME_URL"] || !process.env["REALTIME_PUBLISH_SECRET"]) {
    return;
  }
  const now = Date.now();
  if (now - (lastStepEvent.get(workflowId) ?? 0) < STEP_EVENT_MIN_GAP_MS)
    return;
  lastStepEvent.set(workflowId, now);
  if (lastStepEvent.size > 500) lastStepEvent.clear();
  void import("./realtime.ts")
    .then(({ publishWorkspaceEvent }) =>
      publishWorkspaceEvent(workspaceId, {
        type: "workflow.step.updated",
        workflowId,
      }),
    )
    .catch(() => undefined);
}

async function logStep(input: Parameters<typeof createLog>[0]): Promise<void> {
  await createLog(input);
  announceStep(input.workspaceId, input.workflowId);
}

/**
 * Longest time one worker run keeps claiming, checked between batches. It
 * sits under the one-minute schedule so a backlog is finished by the next
 * sweep instead of by overlapping runs.
 */
export const WORKFLOW_SWEEP_TIMEOUT_MS = 30_000;

type EnrollPayload = {
  workflowId: string;
  publishedVersion?: number;
  triggerKind: string;
  contactKey: string;
  contact: Record<string, unknown>;
  data: Record<string, unknown>;
};

type StepPayload = {
  runId: string;
  nodeId: string;
  stepName: string;
  visit?: number;
};
type RunContext = WorkflowExecutionContext & { publishedVersion?: number };

function json(input: string | unknown): Record<string, unknown> {
  return input && typeof input === "object"
    ? (input as Record<string, unknown>)
    : {};
}

/**
 * Claims and processes one batch of due workflow jobs. The jobs of a batch run
 * side by side: a run has one pending job at a time, so no two of them touch
 * the same run.
 */
export async function processWorkflowBatch(): Promise<{
  claimed: number;
  done: number;
}> {
  const jobs = await claimWorkflowJobs(BATCH);
  const outcomes = await Promise.all(jobs.map(processClaimedJob));
  return { claimed: jobs.length, done: outcomes.filter(Boolean).length };
}

/** Runs one claimed job and settles it; true when it completed. */
async function processClaimedJob(job: WorkflowJobRecord): Promise<boolean> {
  try {
    await processJob(job);
    await completeWorkflowJob(job.workspaceId, job.id, job.revision);
    return true;
  } catch (error) {
    const permanent = error instanceof PermanentStepError;
    const timedOut = error instanceof StepTimeoutError;
    const retryAt = Temporal.Instant.fromEpochMilliseconds(
      Date.now() + backoffMs(job.attempts),
    );
    const failed = await failWorkflowJob(
      job.workspaceId,
      job.id,
      job.revision,
      errorDetails(error),
      retryAt,
      permanent,
      timedOut ? 2 : WORKFLOW_JOB_MAX_ATTEMPTS,
    );
    if (failed && job.runId) {
      const run = await getRun(job.workspaceId, job.runId);
      const payload = json(job.payload) as Partial<StepPayload>;
      const stepName =
        payload.stepName ??
        (run
          ? await publishedStepName(job.workspaceId, run, payload.nodeId)
          : null) ??
        "Step";
      await logStep({
        workspaceId: job.workspaceId,
        workflowId: job.workflowId,
        runId: job.runId,
        stepId: payload.nodeId ?? null,
        stepName,
        status: "failed",
        message: errorMessage(error).slice(0, 500),
        attempt: Math.max(1, job.attempts),
      });
    }
    if (
      failed &&
      (permanent || timedOut || job.attempts >= WORKFLOW_JOB_MAX_ATTEMPTS)
    ) {
      await failRunForJob(job);
    }
    return false;
  }
}

/**
 * Processes batches until none are due or the timeout passes, so a run moves
 * through its steps in one worker invocation instead of one per sweep. A
 * claimed batch is always finished, because an abandoned job would hold its
 * lease until it expires.
 */
export async function processWorkflowJobs(
  options: { timeoutMs?: number } = {},
): Promise<{ claimed: number; done: number }> {
  const result = { claimed: 0, done: 0 };
  const deadline =
    Date.now() + (options.timeoutMs ?? WORKFLOW_SWEEP_TIMEOUT_MS);
  for (;;) {
    const batch = await processWorkflowBatch();
    result.claimed += batch.claimed;
    result.done += batch.done;
    if (Date.now() >= deadline) return result;
    if (batch.claimed === 0) {
      const next = await nextQueuedWorkflowJobAt();
      if (!next) return result;
      const waitMs = Math.min(
        deadline - Date.now(),
        Math.max(0, Temporal.Instant.from(next).epochMilliseconds - Date.now()),
      );
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }
}

/** Ends runs whose worker job disappeared without leaving a continuation. */
export async function reapStalledWorkflowRuns(): Promise<number> {
  const idleSince = Temporal.Now.instant().subtract({ minutes: 5 });
  const runs = await listStalledWorkflowRuns(idleSince);
  let stopped = 0;
  for (const run of runs) {
    if (isWorkflowRunFinished(run.status)) continue;
    const updated = await updateRun(run.workspaceId, run.id, run.revision, {
      status: "failed",
      finished: true,
    });
    if (!updated) continue;
    await logStep({
      workspaceId: run.workspaceId,
      workflowId: run.workflowId,
      runId: run.id,
      stepId: run.currentStepId,
      stepName: "Workflow run",
      status: "failed",
      message: "The workflow stopped because its worker job was lost.",
    });
    await setEnrollmentStatus(run.workspaceId, run.enrollmentId, "stopped");
    stopped += 1;
  }
  return stopped;
}

/** A job that can't retry any more ends its run; the stack stays on the job. */
async function failRunForJob(job: WorkflowJobRecord): Promise<void> {
  if (!job.runId) return;
  const run = await getRun(job.workspaceId, job.runId);
  if (!run || run.status === "completed" || run.status === "failed") return;
  const failed = await updateRun(job.workspaceId, run.id, run.revision, {
    status: "failed",
    finished: true,
  });
  if (!failed) return;
  if (run.enrollmentId) {
    await setEnrollmentStatus(job.workspaceId, run.enrollmentId, "stopped");
  }
}

/**
 * Jobs queued before the payload carried a step name (and failed jobs that
 * `retryRun` requeues as-is) are named from the published version their run
 * was pinned to, so the execution log never shows a generic "Step".
 */
async function publishedStepName(
  workspaceId: string,
  run: WorkflowRunRecord,
  nodeId: string | undefined,
): Promise<string | null> {
  if (!nodeId) return null;
  const workflow = await loadPublishedWorkflow(
    workspaceId,
    run.workflowId,
    (json(run.context) as RunContext).publishedVersion,
  );
  if (!workflow) return null;
  return findNode(workflow.document as WorkflowDocument, nodeId)?.name ?? null;
}

/**
 * A published version is an immutable snapshot, so a step of a long run can
 * reuse it instead of reading it again from the database for every step.
 * Reads with no pinned version ask for the live one and are never cached.
 */
const PUBLISHED_CACHE_MAX = 200;
const publishedCache = new Map<string, PublishedWorkflow>();

export function clearPublishedWorkflowCache(): void {
  publishedCache.clear();
}

async function loadPublishedWorkflow(
  workspaceId: string,
  workflowId: string,
  version?: number,
): Promise<PublishedWorkflow | null> {
  if (version === undefined) {
    return getPublishedWorkflow(workspaceId, workflowId);
  }
  const key = `${workspaceId}:${workflowId}:${version}`;
  const hit = publishedCache.get(key);
  if (hit) {
    publishedCache.delete(key);
    publishedCache.set(key, hit);
    return hit;
  }
  const loaded = await getPublishedWorkflow(workspaceId, workflowId, version);
  if (loaded) {
    publishedCache.set(key, loaded);
    if (publishedCache.size > PUBLISHED_CACHE_MAX) {
      const oldest = publishedCache.keys().next().value;
      if (oldest !== undefined) publishedCache.delete(oldest);
    }
  }
  return loaded;
}

function backoffMs(attempts: number): number {
  return Math.min(15_000, 1_000 * 2 ** Math.max(0, attempts - 1));
}

async function processJob(job: WorkflowJobRecord): Promise<void> {
  if (job.kind === "enroll") {
    await processEnroll(job);
    return;
  }
  await processStep(job);
}

async function processEnroll(job: WorkflowJobRecord): Promise<void> {
  const payload = json(job.payload) as unknown as EnrollPayload;
  const workflow = await loadPublishedWorkflow(
    job.workspaceId,
    payload.workflowId,
    payload.publishedVersion,
  );
  if (!workflow) throw new Error("Published workflow version not found");
  const document = workflow.document as WorkflowDocument;
  const trigger = triggerNodeFor(document, payload.triggerKind);
  if (!trigger) return;

  const enrollment = await createEnrollment({
    id: job.id,
    workspaceId: job.workspaceId,
    workflowId: workflow.id,
    contactKey: payload.contactKey,
  });
  const context = initialContext(
    payload.triggerKind,
    payload.contact,
    payload.data,
  );
  const contactId = await resolveContactKey(
    job.workspaceId,
    payload.contactKey,
  );
  if (contactId) context.values["contactId"] = contactId;
  const next = advance(document, trigger, context);
  const run = await createRun({
    id: job.id,
    workspaceId: job.workspaceId,
    workflowId: workflow.id,
    enrollmentId: enrollment.id,
    context: {
      ...next.context,
      publishedVersion: workflow.publishedVersion,
    } as WorkflowRunCreate["context"],
  });
  if (
    run.status === "completed" ||
    run.status === "failed" ||
    run.status === "stopped"
  )
    return;
  if (Date.now() - Date.parse(run.startedAt) >= WORKFLOW_MAX_RUN_MS) {
    throw new PermanentStepError(
      `Workflow run timed out after ${WORKFLOW_MAX_RUN_MS / 86_400_000} days.`,
    );
  }
  await logStep({
    workspaceId: job.workspaceId,
    workflowId: workflow.id,
    runId: run.id,
    stepId: trigger.id,
    stepName: trigger.name,
    status: "ran",
    message: `Enrolled from ${payload.triggerKind}`,
  });
  if (!next.node || next.error) {
    await updateRun(job.workspaceId, run.id, run.revision, {
      status: next.error ? "failed" : "completed",
      finished: true,
    });
    if (next.error) {
      await logStep({
        workspaceId: job.workspaceId,
        workflowId: workflow.id,
        runId: run.id,
        stepId: trigger.id,
        stepName: trigger.name,
        status: "failed",
        message: next.error.slice(0, 500),
      });
    } else {
      await setEnrollmentStatus(job.workspaceId, enrollment.id, "completed");
    }
    return;
  }
  await enqueueStep(
    job.workspaceId,
    workflow.id,
    run.id,
    next.node.id,
    next.node.name,
    undefined,
    visitCount(next.context, next.node.id),
  );
}

async function enqueueStep(
  workspaceId: string,
  workflowId: string,
  runId: string,
  nodeId: string,
  stepName: string,
  waitUntil?: Temporal.Instant,
  visit = 0,
): Promise<void> {
  await enqueueWorkflowJob(
    stepJob(workspaceId, workflowId, runId, nodeId, stepName, waitUntil, visit),
  );
}

function stepJob(
  workspaceId: string,
  workflowId: string,
  runId: string,
  nodeId: string,
  stepName: string,
  waitUntil: Temporal.Instant | undefined,
  visit: number,
): WorkflowJobInsert {
  return {
    workspaceId,
    workflowId,
    enrollmentId: null,
    runId,
    kind: waitUntil ? "wait" : "execute",
    payload: { runId, nodeId, stepName, visit } satisfies StepPayload,
    idempotencyKey: `${runId}:${nodeId}:${waitUntil ? "wait" : "execute"}:${visit}`,
    ...(waitUntil ? { runAt: waitUntil } : {}),
  };
}

async function processStep(job: WorkflowJobRecord): Promise<void> {
  const payload = json(job.payload) as unknown as StepPayload;
  const run = await getRun(job.workspaceId, payload.runId);
  if (
    !run ||
    run.status === "completed" ||
    run.status === "failed" ||
    run.status === "stopped"
  )
    return;
  const context = json(run.context) as unknown as RunContext;
  const workflow = await loadPublishedWorkflow(
    job.workspaceId,
    run.workflowId,
    context.publishedVersion,
  );
  const document = workflow?.document as WorkflowDocument | undefined;
  const node = document && findNode(document, payload.nodeId);
  if (!workflow || !document || !node) {
    const failed = await updateRun(job.workspaceId, run.id, run.revision, {
      status: "failed",
      finished: true,
    });
    if (failed) {
      await logStep({
        workspaceId: job.workspaceId,
        workflowId: run.workflowId,
        runId: run.id,
        stepId: payload.nodeId,
        stepName: "Published step unavailable",
        status: "failed",
        message:
          "The pending step is missing from the published workflow version.",
        attempt: Math.max(1, job.attempts),
      });
      if (run.enrollmentId)
        await setEnrollmentStatus(job.workspaceId, run.enrollmentId, "stopped");
    }
    return;
  }
  const visit = payload.visit ?? visitCount(context, node.id);
  const idempotencyKey = `${run.id}:${node.id}:${job.kind}:${visit}`;
  const previous = await getStepResult(
    job.workspaceId,
    run.id,
    node.id,
    idempotencyKey,
  );
  let detail = "Step applied";
  let status: "ran" | "skipped" = "ran";
  let nextContext = context;
  let durationMs: number | undefined;

  if (previous !== null) {
    status = "skipped";
    detail = "Replayed from recorded result";
    nextContext =
      (json(previous)["context"] as WorkflowExecutionContext) ?? context;
  } else {
    const actionStartedAt = performance.now();
    const controller = new AbortController();
    const outcome = await withTimeout(
      applyWorkflowAction(
        job.workspaceId,
        node,
        context,
        run.id,
        idempotencyKey,
        controller.signal,
        workflow.id,
      ),
      node.timeoutMs ?? WORKFLOW_STEP_TIMEOUT.defaultMs,
      `Step "${node.name}"`,
      () => controller.abort(),
    );
    durationMs = Math.min(
      WORKFLOW_LOG_DURATION_MAX_MS,
      Math.max(0, Math.round(performance.now() - actionStartedAt)),
    );
    detail = outcome.detail;
    nextContext = outcome.context;
    await recordStepResult({
      workspaceId: job.workspaceId,
      runId: run.id,
      stepId: node.id,
      idempotencyKey,
      output: { context: nextContext } as WorkflowRunCreate["context"],
    });
  }

  await logStep({
    workspaceId: job.workspaceId,
    workflowId: workflow.id,
    runId: run.id,
    stepId: node.id,
    stepName: node.name,
    status,
    message: detail,
    ...(durationMs !== undefined ? { durationMs } : {}),
    attempt: Math.max(1, job.attempts),
  });

  const next = advance(document, node, nextContext);
  const wait = waitDurationMs(node.config);
  const waiting = !next.error && wait > 0 && job.kind !== "wait";
  const statusAfterStep = next.error
    ? "failed"
    : waiting
      ? "waiting"
      : next.node
        ? "running"
        : "completed";
  const continuation = waiting
    ? stepJob(
        job.workspaceId,
        workflow.id,
        run.id,
        node.id,
        node.name,
        Temporal.Now.instant().add({ milliseconds: wait }),
        visit,
      )
    : next.node && !next.error
      ? stepJob(
          job.workspaceId,
          workflow.id,
          run.id,
          next.node.id,
          next.node.name,
          undefined,
          visitCount(next.context, next.node.id),
        )
      : undefined;
  const advanced = await finishWorkflowStep({
    job,
    runId: run.id,
    revision: run.revision,
    patch: {
      context: {
        ...(waiting ? nextContext : next.context),
        publishedVersion: workflow.publishedVersion,
      } as WorkflowRunCreate["context"],
      currentStepId: node.id,
      status: statusAfterStep,
      finished: statusAfterStep === "completed" || statusAfterStep === "failed",
    },
    ...(continuation ? { next: continuation } : {}),
  });
  if (!advanced) return;
  if (next.error) {
    await logStep({
      workspaceId: job.workspaceId,
      workflowId: workflow.id,
      runId: run.id,
      stepId: node.id,
      stepName: node.name,
      status: "failed",
      message: next.error.slice(0, 500),
      ...(durationMs !== undefined ? { durationMs } : {}),
      attempt: Math.max(1, job.attempts),
    });
    return;
  }

  if (waiting) {
    await logStep({
      workspaceId: job.workspaceId,
      workflowId: workflow.id,
      runId: run.id,
      stepId: node.id,
      stepName: node.name,
      status: "waiting",
      message: `Waiting ${String(node.config["timePeriod"])} ${String(node.config["unit"])}`,
      ...(durationMs !== undefined ? { durationMs } : {}),
      attempt: Math.max(1, job.attempts),
    });
  }
}
