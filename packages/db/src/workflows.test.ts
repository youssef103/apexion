import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import type { WorkflowLogRecord } from "./workflows.ts";

type SortTerm = { field: string; direction: "asc" | "desc" };
type SortField = { asc: () => SortTerm; desc: () => SortTerm };
type QueryBuilder = {
  where: (criteria: Record<string, unknown>) => QueryBuilder;
  orderBy: (
    order:
      | ((fields: Record<string, SortField>) => SortTerm)
      | ((fields: Record<string, SortField>) => SortTerm)[],
  ) => QueryBuilder;
  limit: (value: number) => QueryBuilder;
  offset: (value: number) => QueryBuilder;
  all: () => Promise<WorkflowLogRecord[]>;
  first: () => Promise<WorkflowLogRecord | null>;
  create: (input: Record<string, unknown>) => Promise<{ id: string }>;
};
type SqlPlan = { kind?: string; text: string; values: unknown[] };
type RunRow = {
  id: string;
  workspaceId: string;
  workflowId: string;
  status: "running" | "waiting" | "completed" | "failed" | "stopped";
  startedAt: string;
};
type EnrollmentRow = {
  id: string;
  workspaceId: string;
  workflowId: string;
  status: "active" | "completed" | "stopped";
  startedAt: string;
};

const workspaceId = "00000000-0000-4000-8000-000000000001";
const otherWorkspaceId = "00000000-0000-4000-8000-000000000002";
const workflowId = "00000000-0000-4000-8000-000000000003";
const otherWorkflowId = "00000000-0000-4000-8000-000000000004";
const firstRunId = "00000000-0000-4000-8000-000000000005";
const secondRunId = "00000000-0000-4000-8000-000000000006";

const workflowRuns: RunRow[] = [
  {
    id: firstRunId,
    workspaceId,
    workflowId,
    status: "running",
    startedAt: "2026-11-29T10:00:00.000Z",
  },
  {
    id: secondRunId,
    workspaceId,
    workflowId,
    status: "completed",
    startedAt: "2026-11-29T10:01:00.000Z",
  },
];
const workflowEnrollments: EnrollmentRow[] = [
  {
    id: firstRunId,
    workspaceId,
    workflowId,
    status: "active",
    startedAt: "2026-11-29T10:00:00.000Z",
  },
  {
    id: secondRunId,
    workspaceId,
    workflowId,
    status: "completed",
    startedAt: "2026-11-29T10:01:00.000Z",
  },
];

const logRows: WorkflowLogRecord[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    workspaceId,
    workflowId,
    runId: firstRunId,
    stepId: "00000000-0000-4000-8000-000000000201",
    stepName: "First",
    status: "ran",
    message: "First event",
    createdAt: "2026-11-29T10:00:03.000Z",
    durationMs: 125,
    attempt: 1,
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    workspaceId,
    workflowId,
    runId: firstRunId,
    stepId: "00000000-0000-4000-8000-000000000203",
    stepName: "Third",
    status: "failed",
    message: "Third failed",
    createdAt: "2026-11-29T10:00:02.000Z",
    durationMs: null,
    attempt: 5,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    workspaceId,
    workflowId,
    runId: firstRunId,
    stepId: "00000000-0000-4000-8000-000000000202",
    stepName: "Second",
    status: "ran",
    message: "Second event",
    createdAt: "2026-11-29T10:00:02.000Z",
    durationMs: 20,
    attempt: 2,
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    workspaceId,
    workflowId,
    runId: secondRunId,
    stepId: "00000000-0000-4000-8000-000000000204",
    stepName: "Other run",
    status: "failed",
    message: "Other run failed",
    createdAt: "2026-11-29T10:00:04.000Z",
    durationMs: 10,
    attempt: 1,
  },
  {
    id: "00000000-0000-4000-8000-000000000105",
    workspaceId,
    workflowId: otherWorkflowId,
    runId: "00000000-0000-4000-8000-000000000007",
    stepId: "00000000-0000-4000-8000-000000000205",
    stepName: "Other workflow",
    status: "failed",
    message: "Other workflow failed",
    createdAt: "2026-11-29T10:00:05.000Z",
    durationMs: 10,
    attempt: 1,
  },
  {
    id: "00000000-0000-4000-8000-000000000106",
    workspaceId: otherWorkspaceId,
    workflowId,
    runId: "00000000-0000-4000-8000-000000000008",
    stepId: "00000000-0000-4000-8000-000000000206",
    stepName: "Other workspace",
    status: "failed",
    message: "Other workspace failed",
    createdAt: "2026-11-29T10:00:06.000Z",
    durationMs: 10,
    attempt: 1,
  },
];

const insertedLogs: Record<string, unknown>[] = [];
const sortFields = new Proxy({} as Record<string, SortField>, {
  get: (_target, property) => ({
    asc: () => ({ field: String(property), direction: "asc" as const }),
    desc: () => ({ field: String(property), direction: "desc" as const }),
  }),
});

function queryBuilder(): QueryBuilder {
  let criteria: Record<string, unknown> = {};
  let order: SortTerm[] = [];
  let limit: number | null = null;
  let offset = 0;
  const builder: QueryBuilder = {
    where(next) {
      criteria = next;
      return builder;
    },
    orderBy(sorters) {
      const list = Array.isArray(sorters) ? sorters : [sorters];
      order = list.map((sorter) => sorter(sortFields));
      return builder;
    },
    limit(value) {
      limit = value;
      return builder;
    },
    offset(value) {
      offset = value;
      return builder;
    },
    async all() {
      const selected = logRows.filter((row) =>
        Object.entries(criteria).every(
          ([key, value]) =>
            (row as unknown as Record<string, unknown>)[key] === value,
        ),
      );
      selected.sort((left, right) => {
        for (const term of order) {
          const a = String(
            (left as unknown as Record<string, unknown>)[term.field],
          );
          const b = String(
            (right as unknown as Record<string, unknown>)[term.field],
          );
          const comparison = a.localeCompare(b);
          if (comparison !== 0) {
            return term.direction === "desc" ? -comparison : comparison;
          }
        }
        return 0;
      });
      return selected.slice(
        offset,
        limit === null ? undefined : offset + limit,
      );
    },
    async first() {
      const [first] = await builder.all();
      return first ?? null;
    },
    async create(input) {
      insertedLogs.push(input);
      return { id: String(input["id"] ?? "created") };
    },
  };
  return builder;
}

const raw = {
  sql(strings: TemplateStringsArray, ...values: unknown[]) {
    const text = strings.join("?");
    return {
      affectedCount: () => ({ build: () => ({ kind: "snapshot" }) }),
      returnsRow: (_shape: unknown) => ({
        build: () => ({ kind: "sql", text, values }) satisfies SqlPlan,
      }),
    };
  },
};

const tx = {
  execute: async () => {},
  async query<T extends Record<string, unknown>>(plan: unknown): Promise<T[]> {
    const query = plan as SqlPlan;
    if (query.text.includes("FROM workflow_enrollments")) {
      const activeEnrollments = workflowEnrollments
        .filter(
          (enrollment) =>
            enrollment.workspaceId === query.values[0] &&
            enrollment.workflowId === query.values[1] &&
            enrollment.status === "active",
        )
        .sort(
          (left, right) =>
            right.startedAt.localeCompare(left.startedAt) ||
            right.id.localeCompare(left.id),
        );
      const runs = workflowRuns
        .filter(
          (run) =>
            run.workspaceId === query.values[0] &&
            run.workflowId === query.values[1],
        )
        .sort((left, right) => {
          return (
            right.startedAt.localeCompare(left.startedAt) ||
            right.id.localeCompare(left.id)
          );
        });
      return [
        {
          runId: activeEnrollments[0]?.id ?? runs[0]?.id ?? null,
          isRunning: activeEnrollments.length > 0 ? "true" : "false",
        },
      ] as unknown as T[];
    }
    if (query.text.includes("DISTINCT ON (step_id)")) {
      const rows = logRows
        .filter(
          (row) =>
            row.workspaceId === query.values[0] &&
            row.workflowId === query.values[1] &&
            row.runId === query.values[2] &&
            row.stepId !== null,
        )
        .sort(
          (left, right) =>
            left.stepId!.localeCompare(right.stepId!) ||
            right.createdAt.localeCompare(left.createdAt) ||
            right.id.localeCompare(left.id),
        );
      const latestByStep = new Map<string, WorkflowLogRecord>();
      for (const row of rows) {
        if (!latestByStep.has(row.stepId!)) latestByStep.set(row.stepId!, row);
      }
      return [...latestByStep.values()].slice(0, 300) as unknown as T[];
    }
    if (query.text.includes("FILTER (WHERE status = 'failed')")) {
      const ids = new Set(String(query.values[1]).split(","));
      const rows = logRows.filter(
        (row) => row.workspaceId === query.values[0] && ids.has(row.workflowId),
      );
      return [
        {
          total: rows.length,
          failed: rows.filter((row) => row.status === "failed").length,
        } as unknown as T,
      ];
    }
    const runId = String(query.values[2] ?? "");
    const rows = logRows.filter(
      (row) =>
        row.workspaceId === query.values[0] &&
        row.workflowId === query.values[1] &&
        (!runId || row.runId === runId),
    );
    return [{ total: rows.length } as unknown as T];
  },
  orm: { public: { WorkflowLog: { select: () => queryBuilder() } } },
};

const db = {
  raw,
  runtime: () => ({ query: tx.query }),
  transaction: async <T>(work: (transaction: typeof tx) => Promise<T>) =>
    await work(tx),
  orm: tx.orm,
};

mock.module("./client.ts", { namedExports: { getDb: () => db } });
mock.module("./errors.ts", {
  namedExports: { isUniqueViolation: () => false },
});
mock.module("./varchar.ts", {
  namedExports: { asVarchar: (value: unknown) => value },
});
const workflowStore = await import("./workflows.ts");
const { countWorkflowLogs, createLog, listLogs } = workflowStore;

test("getWorkflowRunStatus chooses an active run and returns bounded snapshots", async () => {
  const getStatus = Reflect.get(workflowStore, "getWorkflowRunStatus") as
    | ((
        workspaceId: string,
        workflowId: string,
      ) => Promise<{
        runId: string | null;
        isRunning: boolean;
        latestLogs: WorkflowLogRecord[];
        steps: WorkflowLogRecord[];
      }>)
    | undefined;
  assert.ok(getStatus);

  const extraLogs = Array.from({ length: 105 }, (_, index) => ({
    ...logRows[0]!,
    id: `00000000-0000-4000-8000-${String(index + 500).padStart(12, "0")}`,
    stepId: `00000000-0000-4000-8000-${String(index + 600).padStart(12, "0")}`,
    stepName: `Recent ${index}`,
    createdAt: new Date(Date.UTC(2026, 10, 29, 10, 1, index)).toISOString(),
  }));
  logRows.push(...extraLogs);
  try {
    const status = await getStatus(workspaceId, workflowId);

    assert.equal(status.runId, firstRunId);
    assert.equal(status.isRunning, true);
    assert.equal(status.latestLogs.length, 100);
    assert.equal(status.latestLogs[0]?.stepName, "Recent 104");
    assert.equal(status.steps.length, 108);
    assert.equal(
      status.steps.find(
        (step) => step.stepId === "00000000-0000-4000-8000-000000000203",
      )?.status,
      "failed",
    );
    const activeEnrollments = Array.from({ length: 12 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 700).padStart(12, "0")}`,
      workspaceId,
      workflowId,
      status: "active" as const,
      startedAt: new Date(Date.UTC(2026, 10, 29, 10, 10, index)).toISOString(),
    }));
    workflowEnrollments.push(...activeEnrollments);
    try {
      const live = await getStatus(workspaceId, workflowId);
      assert.equal(live.runId, activeEnrollments.at(-1)?.id);
      assert.equal(live.isRunning, true);
      assert.deepEqual(live.latestLogs, []);
    } finally {
      workflowEnrollments.splice(
        workflowEnrollments.length - activeEnrollments.length,
        activeEnrollments.length,
      );
    }
    const otherWorkspace = await getStatus(otherWorkspaceId, workflowId);
    assert.equal(otherWorkspace.runId, null);
    assert.equal(otherWorkspace.isRunning, false);
  } finally {
    logRows.splice(logRows.length - extraLogs.length, extraLogs.length);
  }
});

test("run status exposes an active enrollment before its run logs exist", async () => {
  const getStatus = Reflect.get(workflowStore, "getWorkflowRunStatus") as
    | ((
        workspaceId: string,
        workflowId: string,
      ) => Promise<{
        runId: string | null;
        isRunning: boolean;
        latestLogs: WorkflowLogRecord[];
        steps: WorkflowLogRecord[];
      }>)
    | undefined;
  assert.ok(getStatus);

  const id = "00000000-0000-4000-8000-000000000900";
  workflowEnrollments.push({
    id,
    workspaceId,
    workflowId,
    status: "active",
    startedAt: "2026-11-29T10:10:00.000Z",
  });
  try {
    const status = await getStatus(workspaceId, workflowId);
    assert.equal(status.runId, id);
    assert.equal(status.isRunning, true);
    assert.deepEqual(status.latestLogs, []);
    assert.deepEqual(status.steps, []);
  } finally {
    workflowEnrollments.pop();
  }
});

test("listLogs returns scoped pages in newest-first deterministic order", async () => {
  const firstPage = await listLogs(workspaceId, workflowId, 1, 2, firstRunId);
  const secondPage = await listLogs(workspaceId, workflowId, 2, 2, firstRunId);

  assert.deepEqual(
    firstPage.items.map((item) => item.id),
    [
      "00000000-0000-4000-8000-000000000101",
      "00000000-0000-4000-8000-000000000103",
    ],
  );
  assert.deepEqual(
    secondPage.items.map((item) => item.id),
    ["00000000-0000-4000-8000-000000000102"],
  );
  assert.equal(firstPage.total, 3);
  assert.equal(secondPage.total, 3);
});

test("countWorkflowLogs only aggregates requested workflows in the workspace", async () => {
  const counts = await countWorkflowLogs(workspaceId, [
    workflowId,
    otherWorkflowId,
  ]);

  assert.deepEqual(counts, { total: 5, failed: 3 });
  assert.deepEqual(await countWorkflowLogs(workspaceId, []), {
    total: 0,
    failed: 0,
  });
});

test("createLog persists step duration and attempt metadata", async () => {
  insertedLogs.length = 0;
  await createLog({
    workspaceId,
    workflowId,
    runId: firstRunId,
    stepId: "00000000-0000-4000-8000-000000000201",
    stepName: "First",
    status: "ran",
    message: "Step applied",
    durationMs: 125,
    attempt: 2,
  });

  assert.equal(insertedLogs[0]?.["durationMs"], 125);
  assert.equal(insertedLogs[0]?.["attempt"], 2);
});

test("workflow folder references and deletion counts are workspace scoped", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /WorkflowFolder\.select\("id"\)\s*\.where\(\{ id: folderId, workspaceId \}\)/,
  );
  assert.match(
    source,
    /await assertWorkflowFolder\(workspaceId, input\.folderId\)/g,
  );
  assert.match(source, /\.where\(\{ folderId: id, workspaceId \}\)/);
});

test("abandoned workflow jobs are selected by an expiring claim", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const claim = source
    .slice(
      source.indexOf("export async function claimWorkflowJobs"),
      source.indexOf("export async function completeWorkflowJob"),
    )
    .replace(/\s+/g, " ");
  assert.match(claim, /status\.in\(\["queued", "running"\]\)/);
  assert.match(claim, /runAt\.lte\(now\)/);
  assert.match(claim, /runAt: leaseUntil/);
  assert.match(claim, /status: row\.status, revision: row\.revision/);
});

test("workflow list fetches enrollment counts once for the requested page", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const list = source.slice(
    source.indexOf("export async function listWorkflows"),
    source.indexOf("function countNodes"),
  );
  assert.match(list, /await enrollmentCounts\(\s*workspaceId,\s*page\.map\(/);
  assert.match(list, /totalEnrolled: counts\?\.totalEnrolled \?\? 0/);
  assert.match(list, /activeEnrolled: counts\?\.activeEnrolled \?\? 0/);
  assert.match(source, /FROM workflow_enrollments\s+WHERE workspace_id =/);
  assert.match(source, /GROUP BY workflow_id/);
});

test("unfiltered workflow pagination and its total share a database snapshot", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const page = source.slice(
    source.indexOf("async function unfilteredWorkflowPage"),
    source.indexOf("export async function listWorkflows"),
  );
  assert.match(
    page,
    /SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY/,
  );
  assert.match(page, /SELECT count\(\*\) AS total FROM workflows/);
  assert.match(page, /await tx\.query\(count\)/);
  assert.match(page, /w\.createdAt\.desc\(\).*w\.id\.desc\(\)/);
  assert.match(page, /\.limit\(limit\)\s*\.offset\(offset\)/);
  assert.match(page, /if \(offset >= total\) return \{ page: \[\], total \}/);
});
