import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { randomUUID } from "node:crypto";
import {
  advance,
  findNode,
  initialContext,
  triggerNodeFor,
  visitCount,
  waitDurationMs,
  WORKFLOW_MAX_LOOP_VISITS,
} from "@systemcraft/shared/workflow-executor";
import {
  emptyWorkflowDocument,
  WORKFLOW_LOG_DURATION_MAX_MS,
  WORKFLOW_STEP_TIMEOUT,
} from "@systemcraft/shared/schemas/workflows";
import type { WorkflowNode } from "@systemcraft/shared/schemas/workflows";

type Job = {
  id: string;
  workspaceId: string;
  workflowId: string;
  runId?: string;
  kind: "enroll" | "execute" | "wait";
  payload: unknown;
  idempotencyKey: string;
  revision: number;
  attempts: number;
};

type Run = {
  id: string;
  status: string;
  context: Record<string, unknown>;
  revision: number;
  enrollmentId: string;
};

const state: {
  jobs: Job[];
  runs: Map<string, Run>;
  stepResults: Map<string, unknown>;
  logs: {
    status: string;
    message: string;
    stepName?: string;
    durationMs?: number;
    attempt?: number;
  }[];
  applied: string[];
  timeouts: number[];
  failAction: boolean;
  interruptFinish: boolean;
} = {
  jobs: [],
  runs: new Map(),
  stepResults: new Map(),
  logs: [],
  applied: [],
  timeouts: [],
  failAction: false,
  interruptFinish: false,
};

const WORKSPACE = randomUUID();
const WORKFLOW = randomUUID();

function job(input: Partial<Job>): Job {
  return {
    id: randomUUID(),
    workspaceId: WORKSPACE,
    workflowId: WORKFLOW,
    kind: "execute",
    payload: {},
    idempotencyKey: randomUUID(),
    revision: 1,
    attempts: 0,
    ...input,
  };
}

function stepNode(
  kind: string,
  config: Record<string, unknown> = {},
): WorkflowNode {
  return {
    id: randomUUID(),
    type: "action",
    kind: kind as WorkflowNode["kind"],
    name: kind,
    position: { x: 0, y: 0 },
    config,
  };
}

function document(nodes: WorkflowNode[]) {
  const doc = emptyWorkflowDocument();
  return {
    ...doc,
    nodes,
    edges: nodes.slice(0, -1).map((current, index) => ({
      id: randomUUID(),
      source: current.id,
      target: nodes[index + 1]!.id,
      sourceHandle: "out" as const,
      label: "",
    })),
  };
}

const db: Record<string, unknown> = {
  WORKFLOW_JOB_MAX_ATTEMPTS: 5,
  claimWorkflowJobs: async () => {
    const next = state.jobs.shift();
    return next ? [next] : [];
  },
  nextQueuedWorkflowJobAt: async () => null,
  listStalledWorkflowRuns: async () => [],
  isWorkflowRunFinished: (status: string) =>
    status === "completed" || status === "failed" || status === "stopped",
  completeWorkflowJob: async () => {},
  failWorkflowJob: async () => state.failAction,
  createEnrollment: async () => ({ id: randomUUID() }),
  createRun: async (input: {
    id?: string;
    context: Record<string, unknown>;
  }) => {
    const id = input.id ?? randomUUID();
    const existing = state.runs.get(id);
    if (existing) return existing;
    const run: Run = {
      id,
      status: "running",
      context: input.context,
      revision: 1,
      enrollmentId: randomUUID(),
    };
    state.runs.set(run.id, run);
    return run;
  },
  getRun: async (_workspaceId: string, id: string) =>
    state.runs.get(id) ?? null,
  finishWorkflowStep: async ({
    job: current,
    revision,
    patch,
    next,
  }: {
    job: Job;
    revision: number;
    patch: Record<string, unknown>;
    next?: { idempotencyKey: string; kind: Job["kind"]; payload: unknown };
  }) => {
    if (state.interruptFinish) {
      state.interruptFinish = false;
      throw new Error("worker interrupted before finalization");
    }
    const { runId } = current.payload as { runId: string };
    const run = state.runs.get(runId);
    if (!run || run.revision !== revision) return false;
    Object.assign(run, patch);
    run.revision += 1;
    if (
      next &&
      !state.jobs.some(
        (queued) => queued.idempotencyKey === next.idempotencyKey,
      )
    ) {
      state.jobs.push(job(next));
    }
    return true;
  },
  updateRun: async (
    _workspaceId: string,
    id: string,
    revision: number,
    patch: Record<string, unknown>,
  ) => {
    const run = state.runs.get(id);
    if (!run || run.revision !== revision) return null;
    Object.assign(run, patch);
    run.revision += 1;
    return run;
  },
  getWorkflow: async () => ({ id: WORKFLOW, document: currentDocument }),
  getPublishedWorkflow: async (
    _workspaceId: string,
    _id: string,
    version?: number,
  ) => {
    const resolved = version ?? latestPublishedVersion;
    const snapshot = snapshots.get(resolved);
    return snapshot
      ? { id: WORKFLOW, document: snapshot, publishedVersion: resolved }
      : null;
  },
  enqueueWorkflowJob: async (input: {
    idempotencyKey: string;
    payload: unknown;
    kind: Job["kind"];
  }) => {
    if (
      state.jobs.some(
        (queued) => queued.idempotencyKey === input.idempotencyKey,
      )
    ) {
      return { duplicate: true };
    }
    state.jobs.push(
      job({
        kind: input.kind,
        payload: input.payload,
        idempotencyKey: input.idempotencyKey,
      }),
    );
    return { duplicate: false };
  },
  getStepResult: async (
    _workspaceId: string,
    runId: string,
    stepId: string,
    key: string,
  ) => state.stepResults.get(`${runId}:${stepId}:${key}`) ?? null,
  recordStepResult: async (input: {
    runId: string;
    stepId: string;
    idempotencyKey: string;
    output: unknown;
  }) => {
    state.stepResults.set(
      `${input.runId}:${input.stepId}:${input.idempotencyKey}`,
      input.output,
    );
  },
  setEnrollmentStatus: async () => {},
  createLog: async (input: {
    status: string;
    message: string;
    stepName?: string;
    durationMs?: number;
    attempt?: number;
  }) => {
    state.logs.push({
      status: input.status,
      message: input.message,
      stepName: input.stepName,
      durationMs: input.durationMs,
      attempt: input.attempt,
    });
  },
};

let currentDocument = document([]);
let latestPublishedVersion = 1;
const snapshots = new Map([[latestPublishedVersion, currentDocument]]);
class TestPermanentStepError extends Error {}

mock.module("@systemcraft/shared", {
  namedExports: {
    advance,
    findNode,
    initialContext,
    triggerNodeFor,
    visitCount,
    waitDurationMs,
    WORKFLOW_LOG_DURATION_MAX_MS,
    WORKFLOW_STEP_TIMEOUT,
    WORKFLOW_MAX_RUN_MS: 60 * 86_400_000,
  },
});
mock.module("@systemcraft/db", { namedExports: db });
mock.module("./workflow-actions.ts", {
  namedExports: {
    applyWorkflowAction: async (
      _workspaceId: string,
      node: WorkflowNode,
      context: {
        values: Record<string, unknown>;
        visits: Record<string, number>;
        [key: string]: unknown;
      },
      _runId: string,
      idempotencyKey: string,
    ) => {
      if (state.failAction) throw new TestPermanentStepError("Action failed");
      state.applied.push(`${node.id}:${idempotencyKey}`);
      return {
        detail: "ran",
        context: {
          ...context,
          values: {
            ...context.values,
            [node.id]: (Number(context.values[node.id]) || 0) + 1,
          },
        },
      };
    },
    resolveContactKey: async () => null,
  },
});
mock.module("./log.ts", {
  namedExports: { errorMessage: (error: unknown) => String(error) },
});
mock.module("./step-errors.ts", {
  namedExports: {
    errorDetails: (error: unknown) =>
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    PermanentStepError: TestPermanentStepError,
    StepTimeoutError: class TestStepTimeoutError extends Error {},
    withTimeout: async (work: Promise<unknown>, timeoutMs: number) => {
      state.timeouts.push(timeoutMs);
      return await work;
    },
  },
});

const {
  clearPublishedWorkflowCache,
  processWorkflowBatch,
  processWorkflowJobs,
} = await import("./workflows.ts");

function reset(nodes: WorkflowNode[]) {
  clearPublishedWorkflowCache();
  state.jobs = [];
  state.runs.clear();
  state.stepResults.clear();
  state.logs = [];
  state.applied = [];
  state.timeouts = [];
  state.failAction = false;
  state.interruptFinish = false;
  currentDocument = document(nodes);
  latestPublishedVersion = 1;
  snapshots.clear();
  snapshots.set(latestPublishedVersion, currentDocument);
}

async function drain(limit = 20) {
  for (let i = 0; i < limit && state.jobs.length > 0; i += 1) {
    await processWorkflowJobs();
  }
}

/** Processes one claimed batch, which is all a sweep did before it drained. */
async function batch() {
  await processWorkflowBatch();
}

test("action steps use the configured timeout or the default", async () => {
  const runStep = async (step: WorkflowNode) => {
    reset([step]);
    const runId = randomUUID();
    state.runs.set(runId, {
      id: runId,
      status: "running",
      context: {
        ...initialContext("contactCreated", {}),
        publishedVersion: latestPublishedVersion,
      },
      revision: 1,
      enrollmentId: randomUUID(),
    });
    state.jobs.push(job({ attempts: 2, payload: { runId, nodeId: step.id } }));
    await processWorkflowJobs();
  };

  await runStep(stepNode("contactAddTag"));
  assert.deepEqual(state.timeouts, [45_000]);
  assert.equal(state.logs.at(-1)?.attempt, 2);
  assert.ok(Number.isInteger(state.logs.at(-1)?.durationMs));
  assert.ok((state.logs.at(-1)?.durationMs ?? -1) >= 0);

  await runStep({ ...stepNode("contactAddTag"), timeoutMs: 12_000 });
  assert.deepEqual(state.timeouts, [12_000]);
});

test("a failed action log uses the actual step name", async () => {
  const step = { ...stepNode("contactAddTag"), name: "Add billing tag" };
  reset([step]);
  state.failAction = true;
  const runId = randomUUID();
  state.runs.set(runId, {
    id: runId,
    status: "running",
    context: {
      ...initialContext("contactCreated", {}),
      publishedVersion: latestPublishedVersion,
    },
    revision: 1,
    enrollmentId: randomUUID(),
  });
  state.jobs.push(
    job({
      runId,
      attempts: 5,
      payload: { runId, nodeId: step.id, stepName: step.name },
    }),
  );

  await processWorkflowJobs();

  assert.equal(state.logs.at(-1)?.stepName, step.name);
  assert.equal(state.logs.at(-1)?.attempt, 5);
});

/** Fails a step job that was queued before the payload carried a step name. */
async function failNamelessJob(nodes: WorkflowNode[], nodeId: string) {
  reset(nodes);
  state.failAction = true;
  const runId = randomUUID();
  state.runs.set(runId, {
    id: runId,
    status: "running",
    context: {
      ...initialContext("contactCreated", {}),
      publishedVersion: latestPublishedVersion,
    },
    revision: 1,
    enrollmentId: randomUUID(),
  });
  state.jobs.push(job({ runId, payload: { runId, nodeId } }));
  await processWorkflowJobs();
}

test("a failed job without a stored step name logs the published step name", async () => {
  const step = { ...stepNode("contactAddTag"), name: "Add billing tag" };
  await failNamelessJob([step], step.id);

  assert.equal(state.logs.at(-1)?.stepName, "Add billing tag");
  assert.equal(state.logs.at(-1)?.status, "failed");
});

test("a queued run executes the version matched at dispatch, not later edits or publications", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  const original = stepNode("contactAddTag");
  const replacement = stepNode("contactAddNote");
  reset([trigger, original]);
  state.jobs.push(
    job({
      kind: "enroll",
      payload: {
        workflowId: WORKFLOW,
        publishedVersion: 1,
        triggerKind: "contactCreated",
        contactKey: randomUUID(),
        contact: {},
        data: {},
      },
    }),
  );
  currentDocument = document([trigger, replacement]);
  latestPublishedVersion = 2;
  snapshots.set(2, currentDocument);
  await drain();
  assert.equal(state.applied.length, 1);
  assert.ok(state.applied[0]?.startsWith(`${original.id}:`));
});

test("a reclaimed enrollment job does not start another run", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  reset([trigger, stepNode("contactAddTag")]);
  const enrollment = job({
    kind: "enroll",
    payload: {
      workflowId: WORKFLOW,
      publishedVersion: 1,
      triggerKind: "contactCreated",
      contactKey: randomUUID(),
      contact: {},
      data: {},
    },
  });
  state.jobs.push(enrollment);
  await batch();
  state.jobs.unshift({ ...enrollment, revision: 2 });
  await batch();
  assert.equal(state.runs.size, 1);
  assert.equal(state.jobs.length, 1);
});

test("a reclaimed step reuses the recorded action and enqueues the next step once", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  const first = stepNode("contactAddTag");
  const second = stepNode("contactAddNote");
  reset([trigger, first, second]);
  state.jobs.push(
    job({
      kind: "enroll",
      payload: {
        workflowId: WORKFLOW,
        publishedVersion: 1,
        triggerKind: "contactCreated",
        contactKey: randomUUID(),
        contact: {},
        data: {},
      },
    }),
  );
  await batch();
  const claimed = state.jobs[0]!;
  state.interruptFinish = true;
  await batch();
  assert.equal(
    state.jobs.length,
    0,
    "an interrupted commit does not enqueue the next step",
  );
  state.jobs.push({ ...claimed, revision: claimed.revision + 1 });
  await drain();
  assert.equal(
    state.applied.filter((entry) => entry.startsWith(`${first.id}:`)).length,
    1,
  );
  assert.equal(
    state.applied.filter((entry) => entry.startsWith(`${second.id}:`)).length,
    1,
  );
});

test("a forward goTo step is replayed idempotently on a duplicate job", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  const step = stepNode("contactAddTag", { tags: ["vip"] });
  const tail = stepNode("contactAddNote");
  reset([trigger, step, tail]);
  state.jobs.push(
    job({
      kind: "enroll",
      payload: {
        workflowId: WORKFLOW,
        triggerKind: "contactCreated",
        contactKey: randomUUID(),
        contact: {},
        data: {},
      },
    }),
  );
  await drain();
  const stepRuns = () =>
    state.applied.filter((entry) => entry.startsWith(`${step.id}:`));
  assert.equal(stepRuns().length, 1, "the step ran once");

  const runId = [...state.runs.keys()][0]!;
  state.jobs.push(
    job({
      kind: "execute",
      payload: { runId, nodeId: step.id },
    }),
  );
  await drain(1);
  assert.equal(
    stepRuns().length,
    1,
    "the duplicate job did not re-execute the step",
  );
});

test("a backward goTo re-executes the target once per pass with distinct keys", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  const step = stepNode("contactAddTag", { tags: ["vip"] });
  const jump = stepNode("goTo", { target: step.id });
  reset([trigger, step, jump]);
  state.jobs.push(
    job({
      kind: "enroll",
      payload: {
        workflowId: WORKFLOW,
        triggerKind: "contactCreated",
        contactKey: randomUUID(),
        contact: {},
        data: {},
      },
    }),
  );
  // One batch each for the enrollment, the step, the jump and the second pass.
  for (let i = 0; i < 4; i += 1) await batch();
  const stepRuns = state.applied.filter((entry) =>
    entry.startsWith(`${step.id}:`),
  );
  assert.equal(stepRuns.length, 2, "the looped step executed twice");
  assert.equal(
    new Set(stepRuns).size,
    2,
    "each pass has its own idempotency key",
  );
  assert.ok(
    stepRuns.every((entry) => /:execute:\d+$/.test(entry)),
    stepRuns.join(","),
  );
  const run = [...state.runs.values()][0]!;
  assert.equal(
    (run.context as { visits: Record<string, number> }).visits[step.id],
    2,
  );
});

test("the loop bound fails the run with a clear message and no new job", async () => {
  const step = stepNode("contactAddTag", { tags: ["vip"] });
  const jump = stepNode("goTo", { target: step.id });
  reset([step, jump]);
  const run: Run = {
    id: randomUUID(),
    status: "running",
    context: {
      contact: {},
      trigger: { kind: "contactCreated", data: {} },
      values: {},
      visits: { [step.id]: WORKFLOW_MAX_LOOP_VISITS },
    },
    revision: 1,
    enrollmentId: randomUUID(),
  };
  state.runs.set(run.id, run);
  state.jobs.push(
    job({ kind: "execute", payload: { runId: run.id, nodeId: jump.id } }),
  );
  await drain(1);
  assert.equal(state.runs.get(run.id)?.status, "failed");
  assert.equal(state.jobs.length, 0, "no further step was enqueued");
  assert.ok(
    state.logs.some(
      (entry) =>
        entry.status === "failed" && /Loop limit reached/.test(entry.message),
    ),
  );
});

function enrollJob(): Job {
  return job({
    kind: "enroll",
    payload: {
      workflowId: WORKFLOW,
      publishedVersion: 1,
      triggerKind: "contactCreated",
      contactKey: randomUUID(),
      contact: {},
      data: {},
    },
  });
}

test("one worker run carries a run through every step without another sweep", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  reset([
    trigger,
    stepNode("contactAddTag"),
    stepNode("contactAddNote"),
    stepNode("contactAddTask"),
    stepNode("contactUpdateField"),
  ]);
  state.jobs.push(enrollJob());
  await processWorkflowJobs();
  assert.equal(state.applied.length, 4);
  assert.equal(state.jobs.length, 0);
  assert.equal([...state.runs.values()][0]?.status, "completed");
});

test("a worker run stops claiming once its timeout has passed", async () => {
  const trigger = stepNode("contactCreated");
  trigger.type = "trigger";
  reset([
    trigger,
    stepNode("contactAddTag"),
    stepNode("contactAddNote"),
    stepNode("contactAddTask"),
  ]);
  state.jobs.push(enrollJob());
  await processWorkflowJobs({ timeoutMs: 0 });
  assert.equal(state.applied.length, 0, "only the first batch was processed");
  assert.equal(state.jobs.length, 1, "the next step is left queued");
  await processWorkflowJobs();
  assert.equal(state.applied.length, 3);
  assert.equal(state.jobs.length, 0);
});
