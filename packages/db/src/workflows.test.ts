import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import type { WorkflowLogRecord, WorkflowRecord } from "./workflows.ts";

type SortTerm = { field: string; direction: "asc" | "desc" };
type SortField = { asc: () => SortTerm; desc: () => SortTerm };
type QueryFilter =
  | Record<string, unknown>
  | { kind: "and"; exprs: QueryFilter[] };
type QueryFilterField = {
  eq: (value: unknown) => QueryFilter;
  isNull: () => QueryFilter;
  isNotNull: () => QueryFilter;
};
type QueryBuilder = {
  where: (
    criteria:
      | Record<string, unknown>
      | ((fields: Record<string, QueryFilterField>) => QueryFilter),
  ) => QueryBuilder;
  orderBy: (
    order:
      | ((fields: Record<string, SortField>) => SortTerm)
      | ((fields: Record<string, SortField>) => SortTerm)[],
  ) => QueryBuilder;
  limit: (value: number) => QueryBuilder;
  offset: (value: number) => QueryBuilder;
  all: () => Promise<unknown[]>;
  first: () => Promise<unknown | null>;
  update: (input: Record<string, unknown>) => Promise<unknown | null>;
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

const workflowRows: Record<string, unknown>[] = [
  {
    id: "00000000-0000-4000-8000-000000000301",
    workspaceId,
    name: "Active draft",
    folderId: null,
    status: "draft",
    needsReview: false,
    deletedAt: null,
    createdByUserId: null,
    document: { nodes: [] },
    version: 1,
    publishedVersion: null,
    revision: 0,
    createdAt: { toString: () => "2026-12-03T10:00:00.000Z" },
    updatedAt: { toString: () => "2026-12-03T10:00:00.000Z" },
  },
  {
    id: "00000000-0000-4000-8000-000000000302",
    workspaceId,
    name: "Needs review",
    folderId: null,
    status: "draft",
    needsReview: true,
    deletedAt: null,
    createdByUserId: null,
    document: { nodes: [] },
    version: 1,
    publishedVersion: null,
    revision: 0,
    createdAt: { toString: () => "2026-12-02T10:00:00.000Z" },
    updatedAt: { toString: () => "2026-12-02T10:00:00.000Z" },
  },
  {
    id: "00000000-0000-4000-8000-000000000303",
    workspaceId,
    name: "Deleted published",
    folderId: null,
    status: "published",
    needsReview: true,
    deletedAt: "2026-12-01T10:00:00.000Z",
    createdByUserId: null,
    document: { nodes: [] },
    version: 2,
    publishedVersion: 2,
    revision: 2,
    createdAt: { toString: () => "2026-12-01T10:00:00.000Z" },
    updatedAt: { toString: () => "2026-12-01T10:00:00.000Z" },
  },
  {
    id: "00000000-0000-4000-8000-000000000304",
    workspaceId: otherWorkspaceId,
    name: "Other workspace",
    folderId: null,
    status: "draft",
    needsReview: true,
    deletedAt: null,
    createdByUserId: null,
    document: { nodes: [] },
    version: 1,
    publishedVersion: null,
    revision: 0,
    createdAt: { toString: () => "2026-12-04T10:00:00.000Z" },
    updatedAt: { toString: () => "2026-12-04T10:00:00.000Z" },
  },
];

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

function queryBuilder(
  rows: readonly unknown[],
  createRow?: (input: Record<string, unknown>) => Record<string, unknown>,
): QueryBuilder {
  let criteria: QueryFilter = {};
  let order: SortTerm[] = [];
  let limit: number | null = null;
  let offset = 0;
  const fields = new Proxy({} as Record<string, QueryFilterField>, {
    get: (_target, property) => ({
      eq: (value: unknown) => ({ [String(property)]: value }),
      isNull: () => ({ [String(property)]: null }),
      isNotNull: () => ({ [String(property)]: { not: null } }),
    }),
  });
  const matches = (row: unknown, filter: QueryFilter): boolean => {
    const record = row as Record<string, unknown>;
    const expression = filter as { kind?: string; exprs?: QueryFilter[] };
    if (expression.kind === "and" && Array.isArray(expression.exprs)) {
      return expression.exprs.every((item) => matches(row, item));
    }
    return Object.entries(filter).every(([key, value]) => {
      const actual = record[key];
      if (value && typeof value === "object" && "not" in value) {
        return actual !== (value as { not: unknown }).not;
      }
      return actual === value;
    });
  };
  const builder: QueryBuilder = {
    where(next) {
      criteria = typeof next === "function" ? next(fields) : next;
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
      const selected = rows.filter((row) => matches(row, criteria));
      selected.sort((left, right) => {
        const leftRecord = left as Record<string, unknown>;
        const rightRecord = right as Record<string, unknown>;
        for (const term of order) {
          const a = String(leftRecord[term.field]);
          const b = String(rightRecord[term.field]);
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
    async update(input) {
      const row = rows.find((candidate) => matches(candidate, criteria));
      if (!row) return null;
      Object.assign(row, input);
      return row;
    },
    async create(input) {
      if (createRow) {
        const row = createRow(input);
        (rows as Record<string, unknown>[]).push(row);
        return row as { id: string };
      }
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
      returnsRow: () => ({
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
      if (query.text.includes("GROUP BY workflow_id")) return [];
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
    if (query.text.includes("FROM workflows")) {
      const view = query.values[2];
      const rows = workflowRows.filter((row) => {
        if (
          row["workspaceId"] !== query.values[0] ||
          (query.values[1] !== "" && row["folderId"] !== query.values[1])
        ) {
          return false;
        }
        if (view === "needsReview") {
          return row["deletedAt"] === null && row["needsReview"] === true;
        }
        if (view === "deleted") return row["deletedAt"] !== null;
        return row["deletedAt"] === null;
      });
      return [{ total: rows.length } as unknown as T];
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
  orm: {
    public: {
      WorkflowLog: { select: () => queryBuilder(logRows) },
      Workflow: {
        select: () =>
          queryBuilder(workflowRows, (input) => ({
            id: "00000000-0000-4000-8000-000000000399",
            workspaceId: String(input["workspaceId"]),
            name: String(input["name"]),
            folderId: input["folderId"] as string | null,
            status: "draft",
            needsReview: input["needsReview"] === true,
            deletedAt: null,
            createdByUserId: input["createdByUserId"] ?? null,
            document: input["document"],
            version: 1,
            publishedVersion: null,
            revision: 0,
            createdAt: { toString: () => "2026-12-03T10:00:00.000Z" },
            updatedAt: { toString: () => "2026-12-03T10:00:00.000Z" },
          })),
      },
    },
  },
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
const { countWorkflowLogs, createLog, listLogs, listWorkflows } = workflowStore;

function workflowFixture(
  overrides: Partial<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    id: "00000000-0000-4000-8000-000000000398",
    workspaceId,
    name: "Lifecycle workflow",
    folderId: null,
    status: "draft",
    needsReview: false,
    deletedAt: null,
    createdByUserId: null,
    document: { nodes: [] },
    version: 1,
    publishedVersion: null,
    revision: 0,
    createdAt: { toString: () => "2026-12-03T10:00:00.000Z" },
    updatedAt: { toString: () => "2026-12-03T10:00:00.000Z" },
    ...overrides,
  };
}

test("createWorkflow persists the review state passed by the trusted handler", async () => {
  const createWorkflow = Reflect.get(workflowStore, "createWorkflow") as (
    workspaceId: string,
    input: {
      name: string;
      folderId: string | null;
      document: Record<string, unknown>;
      needsReview: boolean;
      createdByUserId: string;
    },
  ) => Promise<WorkflowRecord>;
  const id = "00000000-0000-4000-8000-000000000399";
  try {
    const created = await createWorkflow(workspaceId, {
      name: "Submitted workflow",
      folderId: null,
      document: { nodes: [] },
      needsReview: true,
      createdByUserId: "member-user-7",
    });
    assert.equal(created.needsReview, true);
    assert.equal(created.deletedAt, null);
    assert.equal(Reflect.get(created, "createdByUserId"), "member-user-7");
  } finally {
    const index = workflowRows.findIndex((row) => row["id"] === id);
    if (index >= 0) workflowRows.splice(index, 1);
  }
});

test("approveWorkflow clears review only for an active workflow", async () => {
  const approveWorkflow = Reflect.get(workflowStore, "approveWorkflow") as (
    workspaceId: string,
    workflowId: string,
  ) => Promise<WorkflowRecord | null>;
  const row = workflowFixture({ needsReview: true });
  workflowRows.push(row);
  try {
    const approved = await approveWorkflow(workspaceId, String(row["id"]));
    assert.equal(approved?.needsReview, false);
    assert.equal(approved?.status, "draft");
    assert.equal(row["needsReview"], false);
  } finally {
    workflowRows.splice(workflowRows.indexOf(row), 1);
  }
});

test("trashWorkflow preserves published state and is idempotent", async () => {
  const trashWorkflow = Reflect.get(workflowStore, "trashWorkflow") as (
    workspaceId: string,
    workflowId: string,
  ) => Promise<WorkflowRecord | null>;
  const row = workflowFixture({
    status: "published",
    needsReview: true,
    publishedVersion: 2,
  });
  workflowRows.push(row);
  try {
    const trashed = await trashWorkflow(workspaceId, String(row["id"]));
    assert.notEqual(trashed?.deletedAt, null);
    assert.equal(trashed?.status, "published");
    assert.equal(trashed?.publishedVersion, 2);
    assert.equal(trashed?.needsReview, true);
    assert.deepEqual(
      await trashWorkflow(workspaceId, String(row["id"])),
      trashed,
    );
  } finally {
    workflowRows.splice(workflowRows.indexOf(row), 1);
  }
});

test("getWorkflowForWebhook excludes trashed workflows", async () => {
  const getWorkflowForWebhook = Reflect.get(
    workflowStore,
    "getWorkflowForWebhook",
  ) as (workflowId: string) => Promise<WorkflowRecord | null>;
  const row = workflowFixture({
    status: "published",
    publishedVersion: 2,
    deletedAt: { toString: () => "2026-12-01T10:00:00.000Z" },
  });
  workflowRows.push(row);
  try {
    assert.equal(await getWorkflowForWebhook(String(row["id"])), null);
  } finally {
    workflowRows.splice(workflowRows.indexOf(row), 1);
  }
});

test("restoreWorkflow retains status and review state and is idempotent", async () => {
  const restoreWorkflow = Reflect.get(workflowStore, "restoreWorkflow") as (
    workspaceId: string,
    workflowId: string,
  ) => Promise<WorkflowRecord | null>;
  const row = workflowFixture({
    status: "published",
    needsReview: true,
    deletedAt: { toString: () => "2026-12-01T10:00:00.000Z" },
  });
  workflowRows.push(row);
  try {
    const restored = await restoreWorkflow(workspaceId, String(row["id"]));
    assert.equal(restored?.deletedAt, null);
    assert.equal(restored?.status, "published");
    assert.equal(restored?.needsReview, true);
    assert.deepEqual(
      await restoreWorkflow(workspaceId, String(row["id"])),
      restored,
    );
  } finally {
    workflowRows.splice(workflowRows.indexOf(row), 1);
  }
});

test("restoreWorkflow fences a stale editor tab from before trash", async () => {
  const trashWorkflow = Reflect.get(workflowStore, "trashWorkflow") as (
    workspaceId: string,
    workflowId: string,
  ) => Promise<WorkflowRecord | null>;
  const restoreWorkflow = Reflect.get(workflowStore, "restoreWorkflow") as (
    workspaceId: string,
    workflowId: string,
  ) => Promise<WorkflowRecord | null>;
  const row = workflowFixture({ revision: 5 });
  workflowRows.push(row);
  try {
    await trashWorkflow(workspaceId, String(row["id"]));
    const restored = await restoreWorkflow(workspaceId, String(row["id"]));
    assert.equal(restored?.revision, 6);
    assert.equal(
      await workflowStore.updateWorkflow(workspaceId, String(row["id"]), 5, {
        name: "Stale edit",
      }),
      null,
    );
    assert.equal(row["name"], "Lifecycle workflow");
  } finally {
    workflowRows.splice(workflowRows.indexOf(row), 1);
  }
});

test("listWorkflows filters active, needs-review, and deleted rows", async () => {
  const input = {
    folderId: null,
    search: "",
    page: 1,
    pageSize: 10,
  };

  const all = await listWorkflows(workspaceId, { ...input, view: "all" });
  const review = await listWorkflows(workspaceId, {
    ...input,
    view: "needsReview",
  });
  const deleted = await listWorkflows(workspaceId, {
    ...input,
    view: "deleted",
  });

  assert.deepEqual(
    all.items.map((item) => item.name),
    ["Active draft", "Needs review"],
  );
  assert.deepEqual(
    review.items.map((item) => item.name),
    ["Needs review"],
  );
  assert.deepEqual(
    deleted.items.map((item) => item.name),
    ["Deleted published"],
  );
  assert.deepEqual([all.total, review.total, deleted.total], [2, 1, 1]);
});

test("listWorkflows returns filtered totals across pages", async () => {
  const result = await listWorkflows(workspaceId, {
    folderId: null,
    view: "all",
    search: "",
    page: 2,
    pageSize: 1,
  });

  assert.equal(result.total, 2);
  assert.deepEqual(
    result.items.map((item) => item.name),
    ["Needs review"],
  );
});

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
