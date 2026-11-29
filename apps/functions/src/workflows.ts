import { Temporal } from "temporal-polyfill";
import {
  advance,
  findNode,
  initialContext,
  triggerNodeFor,
  visitCount,
  waitDurationMs,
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
  recordStepResult,
  setEnrollmentStatus,
  updateRun,
  WORKFLOW_JOB_MAX_ATTEMPTS,
  type WorkflowJobRecord,
  type WorkflowJobInsert,
  type WorkflowRunCreate,
} from "@systemcraft/db";
import { applyWorkflowAction, resolveContactKey } from "./workflow-actions.ts";
import { errorMessage } from "./log.ts";
import {
  errorDetails,
  PermanentStepError,
  withTimeout,
} from "./step-errors.ts";

const BATCH = 10;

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

/** Claims and processes one batch of due workflow jobs. Safe to call twice. */
export async function processWorkflowJobs(): Promise<{
  claimed: number;
  done: number;
}> {
  const jobs = await claimWorkflowJobs(BATCH);
  let done = 0;
  for (const job of jobs) {
    try {
      await processJob(job);
      await completeWorkflowJob(job.workspaceId, job.id, job.revision);
      done += 1;
    } catch (error) {
      const permanent = error instanceof PermanentStepError;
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
      );
      if (failed && (permanent || job.attempts >= WORKFLOW_JOB_MAX_ATTEMPTS)) {
        await failRunForJob(job, errorMessage(error));
      }
    }
  }
  return { claimed: jobs.length, done };
}

/** A job that can't retry any more ends its run; the stack stays on the job. */
async function failRunForJob(
  job: WorkflowJobRecord,
  message: string,
): Promise<void> {
  if (!job.runId) return;
  const run = await getRun(job.workspaceId, job.runId);
  if (!run || run.status === "completed" || run.status === "failed") return;
  const payload = json(job.payload) as Partial<StepPayload>;
  const failed = await updateRun(job.workspaceId, run.id, run.revision, {
    status: "failed",
    finished: true,
  });
  if (!failed) return;
  await createLog({
    workspaceId: job.workspaceId,
    workflowId: run.workflowId,
    runId: run.id,
    stepId: payload.nodeId ?? null,
    stepName: payload.stepName ?? "Step",
    status: "failed",
    message: message.slice(0, 500),
    attempt: Math.max(1, job.attempts),
  });
  if (run.enrollmentId) {
    await setEnrollmentStatus(job.workspaceId, run.enrollmentId, "stopped");
  }
}

function backoffMs(attempts: number): number {
  return Math.min(60_000, 1_000 * 2 ** Math.max(0, attempts - 1));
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
  const workflow = await getPublishedWorkflow(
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
  await createLog({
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
      await createLog({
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
  const workflow = await getPublishedWorkflow(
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
      await createLog({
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
    const outcome = await withTimeout(
      applyWorkflowAction(
        job.workspaceId,
        node,
        context,
        run.id,
        idempotencyKey,
      ),
      node.timeoutMs ?? WORKFLOW_STEP_TIMEOUT.defaultMs,
      `Step "${node.name}"`,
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

  await createLog({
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
    await createLog({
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
    await createLog({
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
