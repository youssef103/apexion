import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client.ts";
import { asVarchar } from "./varchar.ts";
import { isUniqueViolation } from "./errors.ts";

// ---------------------------------------------------------------------------
// Records

export type WorkflowRecord = {
  id: string;
  workspaceId: string;
  name: string;
  folderId: string | null;
  status: "draft" | "published";
  document: unknown;
  version: number;
  publishedVersion: number | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowFolderRecord = {
  id: string;
  name: string;
  createdAt: string;
};

export type WorkflowEnrollmentRecord = {
  id: string;
  workspaceId: string;
  workflowId: string;
  contactKey: string;
  status: "active" | "completed" | "stopped";
  startedAt: string;
  finishedAt: string | null;
};

export type WorkflowRunRecord = {
  id: string;
  workspaceId: string;
  workflowId: string;
  enrollmentId: string;
  status: "running" | "waiting" | "completed" | "failed" | "stopped";
  currentStepId: string | null;
  context: unknown;
  revision: number;
  attempts: number;
  startedAt: string;
  finishedAt: string | null;
};

export type WorkflowLogRecord = {
  id: string;
  workspaceId: string;
  workflowId: string;
  runId: string;
  stepId: string | null;
  stepName: string;
  status: "ran" | "skipped" | "failed" | "waiting";
  message: string;
  createdAt: string;
  durationMs: number | null;
  attempt: number | null;
};

export type WorkflowRunStatusRecord = {
  runId: string | null;
  isRunning: boolean;
  latestLogs: WorkflowLogRecord[];
  steps: Array<Omit<WorkflowLogRecord, "stepId"> & { stepId: string }>;
};

export type WorkflowJobRecord = {
  id: string;
  workspaceId: string;
  workflowId: string;
  enrollmentId: string | null;
  runId: string | null;
  kind: "enroll" | "execute" | "wait";
  payload: unknown;
  idempotencyKey: string;
  status: "queued" | "running" | "completed" | "failed";
  attempts: number;
  runAt: string;
  revision: number;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
};

const workflowFields = [
  "id",
  "workspaceId",
  "name",
  "folderId",
  "status",
  "document",
  "version",
  "publishedVersion",
  "revision",
  "createdAt",
  "updatedAt",
] as const;

type WorkflowRow = Omit<WorkflowRecord, "createdAt" | "updatedAt"> & {
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toWorkflow(row: WorkflowRow): WorkflowRecord {
  return {
    ...row,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

// ---------------------------------------------------------------------------
// Global workflow settings (lazy bootstrap)

export type WorkflowGlobalSettingsRecord = {
  defaultBuilder: "standard" | "advanced";
  whoCanSwitch: string;
  emailNotification: boolean;
  autoSave: boolean;
  pauseWorkflow: boolean;
  pauseFrom: string | null;
  pauseTo: string | null;
  workflowAi: boolean;
};

export type WorkflowGlobalSettingsUpdate =
  Partial<WorkflowGlobalSettingsRecord>;

const globalSettingsFields = [
  "defaultBuilder",
  "whoCanSwitch",
  "emailNotification",
  "autoSave",
  "pauseWorkflow",
  "pauseFrom",
  "pauseTo",
  "workflowAi",
] as const;

async function readGlobalSettings(
  workspaceId: string,
): Promise<WorkflowGlobalSettingsRecord | null> {
  const row = await getDb()
    .orm.public.WorkflowGlobalSettings.select(...globalSettingsFields)
    .where({ workspaceId })
    .first();
  return (row as WorkflowGlobalSettingsRecord | undefined) ?? null;
}

export async function getWorkflowGlobalSettings(
  workspaceId: string,
): Promise<WorkflowGlobalSettingsRecord> {
  const existing = await readGlobalSettings(workspaceId);
  if (existing) return existing;
  await getDb().transaction(async (tx) => {
    try {
      await tx.orm.public.WorkflowGlobalSettings.select("id").create({
        workspaceId,
      });
    } catch (error) {
      if (
        !isUniqueViolation(error, "workflow_global_settings_workspace_id_key")
      ) {
        throw error;
      }
    }
  });
  const result = await readGlobalSettings(workspaceId);
  if (!result) throw new Error("The workflow settings row is gone.");
  return result;
}

export async function updateWorkflowGlobalSettings(
  workspaceId: string,
  update: WorkflowGlobalSettingsUpdate,
): Promise<WorkflowGlobalSettingsRecord> {
  await getWorkflowGlobalSettings(workspaceId);
  await getDb()
    .orm.public.WorkflowGlobalSettings.select("id")
    .where({ workspaceId })
    .update({
      ...(update.defaultBuilder !== undefined
        ? { defaultBuilder: update.defaultBuilder }
        : {}),
      ...(update.whoCanSwitch !== undefined
        ? { whoCanSwitch: asVarchar<40>(update.whoCanSwitch) }
        : {}),
      ...(update.emailNotification !== undefined
        ? { emailNotification: update.emailNotification }
        : {}),
      ...(update.autoSave !== undefined ? { autoSave: update.autoSave } : {}),
      ...(update.pauseWorkflow !== undefined
        ? { pauseWorkflow: update.pauseWorkflow }
        : {}),
      ...(update.pauseFrom !== undefined
        ? { pauseFrom: update.pauseFrom }
        : {}),
      ...(update.pauseTo !== undefined ? { pauseTo: update.pauseTo } : {}),
      ...(update.workflowAi !== undefined
        ? { workflowAi: update.workflowAi }
        : {}),
    });
  const result = await readGlobalSettings(workspaceId);
  if (!result) throw new Error("The workflow settings row is gone.");
  return result;
}

// ---------------------------------------------------------------------------
// Workflows

export type WorkflowSummaryWithCounts = WorkflowRecord & {
  nodeCount: number;
  totalEnrolled: number;
  activeEnrolled: number;
};

async function unfilteredWorkflowPage(
  scope: { workspaceId: string; folderId: string | null },
  offset: number,
  limit: number,
): Promise<{ page: WorkflowRow[]; total: number }> {
  const db = getDb();
  const snapshot = db.raw
    .sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`
    .affectedCount()
    .build();
  const count = db.raw.sql`
    SELECT count(*) AS total FROM workflows
    WHERE workspace_id = ${scope.workspaceId}::uuid
      AND folder_id IS NOT DISTINCT FROM NULLIF(${scope.folderId ?? ""}, '')::uuid`
    .returnsRow({ total: "pg/int8number@1" })
    .build();
  return db.transaction(async (tx) => {
    await tx.execute(snapshot);
    const [{ total } = { total: 0 }] = await tx.query(count);
    if (offset >= total) return { page: [], total };

    const page = await tx.orm.public.Workflow.select(...workflowFields)
      .where(scope)
      .orderBy([(w) => w.createdAt.desc(), (w) => w.id.desc()])
      .limit(limit)
      .offset(offset)
      .all();
    return { page, total };
  });
}

export async function listWorkflows(
  workspaceId: string,
  input: {
    folderId: string | null;
    search: string;
    page: number;
    pageSize: number;
  },
): Promise<{ items: WorkflowSummaryWithCounts[]; total: number }> {
  const scope = { workspaceId, folderId: input.folderId };
  const search = input.search.trim().toLowerCase();
  const start = (input.page - 1) * input.pageSize;
  let page: WorkflowRow[];
  let total: number;
  if (search) {
    const rows = await getDb()
      .orm.public.Workflow.select(...workflowFields)
      .where(scope)
      .orderBy([(w) => w.createdAt.desc(), (w) => w.id.desc()])
      .all();
    const filtered = rows.filter((row) =>
      row.name.toLowerCase().includes(search),
    );
    page = filtered.slice(start, start + input.pageSize);
    total = filtered.length;
  } else {
    ({ page, total } = await unfilteredWorkflowPage(
      scope,
      start,
      input.pageSize,
    ));
  }
  const countsByWorkflow = await enrollmentCounts(
    workspaceId,
    page.map((row) => row.id),
  );
  const items = page.map((row) => {
    const counts = countsByWorkflow.get(row.id);
    return {
      ...toWorkflow(row),
      totalEnrolled: counts?.totalEnrolled ?? 0,
      activeEnrolled: counts?.activeEnrolled ?? 0,
      nodeCount: countNodes(row.document),
    };
  });
  return { items, total };
}

function countNodes(document: unknown): number {
  if (!document || typeof document !== "object") return 0;
  const nodes = (document as Record<string, unknown>)["nodes"];
  return Array.isArray(nodes) ? nodes.length : 0;
}

async function enrollmentCounts(
  workspaceId: string,
  workflowIds: readonly string[],
): Promise<Map<string, { totalEnrolled: number; activeEnrolled: number }>> {
  if (workflowIds.length === 0) return new Map();

  const db = getDb();
  const plan = db.raw.sql`
    SELECT workflow_id AS "workflowId",
           count(*) AS "totalEnrolled",
           count(*) FILTER (WHERE status = 'active') AS "activeEnrolled"
    FROM workflow_enrollments
    WHERE workspace_id = ${workspaceId}::uuid
      AND workflow_id = ANY(string_to_array(${workflowIds.join(",")}, ',')::uuid[])
    GROUP BY workflow_id`
    .returnsRow({
      workflowId: "pg/uuid@1",
      totalEnrolled: "pg/int8number@1",
      activeEnrolled: "pg/int8number@1",
    })
    .build();
  const rows = await db.runtime().query(plan);
  return new Map(rows.map(({ workflowId, ...counts }) => [workflowId, counts]));
}

/** Lookup by id for a capability-authorized webhook; callers verify the signature. */
export async function getWorkflowForWebhook(
  id: string,
): Promise<WorkflowRecord | null> {
  const row = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id })
    .first();
  return row ? toWorkflow(row as WorkflowRow) : null;
}

export async function getWorkflow(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const row = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId })
    .first();
  return row ? toWorkflow(row as WorkflowRow) : null;
}

async function assertWorkflowFolder(
  workspaceId: string,
  folderId: string | null | undefined,
) {
  if (!folderId) return;
  const folder = await getDb()
    .orm.public.WorkflowFolder.select("id")
    .where({ id: folderId, workspaceId })
    .first();
  if (!folder) throw new Error("Workflow folder not found");
}

export async function createWorkflow(
  workspaceId: string,
  input: { name: string; folderId: string | null; document: JsonValue },
): Promise<WorkflowRecord> {
  await assertWorkflowFolder(workspaceId, input.folderId);
  const row = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .create({
      workspaceId,
      name: asVarchar<200>(input.name),
      folderId: input.folderId,
      document: input.document,
      status: "draft",
    });
  return toWorkflow(row as WorkflowRow);
}

/** Fenced save: a stale revision gets `null` back instead of overwriting. */
export async function updateWorkflow(
  workspaceId: string,
  id: string,
  revision: number,
  input: {
    name?: string;
    folderId?: string | null;
    document?: JsonValue;
    bumpVersion?: boolean;
  },
): Promise<WorkflowRecord | null> {
  await assertWorkflowFolder(workspaceId, input.folderId);
  const row = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId, revision })
    .update({
      ...(input.name !== undefined ? { name: asVarchar<200>(input.name) } : {}),
      ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
      ...(input.document !== undefined ? { document: input.document } : {}),
      ...(input.bumpVersion ? { version: revision + 1 } : {}),
      revision: revision + 1,
    });
  return row ? toWorkflow(row as WorkflowRow) : null;
}

export async function deleteWorkflow(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.Workflow.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.Workflow.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

type PublishedWorkflow = {
  id: string;
  publishedVersion: number;
  document: JsonValue;
};

export async function getPublishedWorkflow(
  workspaceId: string,
  id: string,
  version?: number,
): Promise<PublishedWorkflow | null> {
  const db = getDb();
  const publishedVersion =
    version ??
    (
      await db.orm.public.Workflow.select("publishedVersion")
        .where({ id, workspaceId, status: "published" })
        .first()
    )?.publishedVersion;
  if (publishedVersion == null) return null;
  const snapshot = await db.orm.public.WorkflowSnapshot.select("document")
    .where({ workspaceId, workflowId: id, version: publishedVersion })
    .first();
  return snapshot
    ? { id, publishedVersion, document: snapshot.document }
    : null;
}

/** Published workflows with a matching trigger node, for server-side dispatch. */
export async function findPublishedWorkflowsByTrigger(
  workspaceId: string,
  triggerKind: string,
): Promise<PublishedWorkflow[]> {
  const rows = await getDb()
    .orm.public.Workflow.select("id", "publishedVersion")
    .where({ workspaceId, status: "published" })
    .all();
  const snapshots = await Promise.all(
    rows.map(({ id, publishedVersion }) =>
      publishedVersion == null
        ? null
        : getPublishedWorkflow(workspaceId, id, publishedVersion),
    ),
  );
  return snapshots.filter((row): row is PublishedWorkflow => {
    if (!row) return false;
    const doc = row.document as {
      nodes?: Array<{ type?: string; kind?: string }>;
    } | null;
    return (
      doc?.nodes?.some(
        (node) => node.type === "trigger" && node.kind === triggerKind,
      ) ?? false
    );
  });
}

// ---------------------------------------------------------------------------
// Publish snapshots

export async function publishWorkflow(
  workspaceId: string,
  id: string,
  expectedVersion: number,
): Promise<{ record: WorkflowRecord | null; conflict: boolean }> {
  return getDb().transaction(async (tx) => {
    const current = await readWorkflow(tx, workspaceId, id);
    if (!current) return { record: null, conflict: false };
    if (current.version !== expectedVersion) {
      return { record: null, conflict: true };
    }
    const nextVersion = current.version + 1;
    const updated = await tx.orm.public.Workflow.select(...workflowFields)
      .where({ id, workspaceId, revision: current.revision })
      .update({
        status: "published",
        publishedVersion: nextVersion,
        version: nextVersion,
        revision: current.revision + 1,
      });
    if (!updated) return { record: null, conflict: true };
    await tx.orm.public.WorkflowSnapshot.select("id").create({
      workspaceId,
      workflowId: id,
      version: nextVersion,
      document: current.document as JsonValue,
    });
    return { record: toWorkflow(updated as WorkflowRow), conflict: false };
  });
}

async function readWorkflow(
  tx: Tx,
  workspaceId: string,
  id: string,
): Promise<WorkflowRow | null> {
  const row = await tx.orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId })
    .first();
  return (row as WorkflowRow | undefined) ?? null;
}

export type WorkflowSnapshotRecord = {
  id: string;
  version: number;
  document: unknown;
  createdAt: string;
};

/** Published snapshots are immutable and read-only. */
export async function listSnapshots(
  workspaceId: string,
  workflowId: string,
): Promise<WorkflowSnapshotRecord[]> {
  const rows = await getDb()
    .orm.public.WorkflowSnapshot.select(
      "id",
      "version",
      "document",
      "createdAt",
    )
    .where({ workspaceId, workflowId })
    .orderBy((s) => s.version.desc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    document: row.document,
    createdAt: row.createdAt.toString(),
  }));
}

// ---------------------------------------------------------------------------
// Version history (snapshot on every save and publish)

export type WorkflowVersionRecord = {
  id: string;
  number: number;
  document: unknown;
  status: string;
  createdAt: string;
};

export async function recordWorkflowVersion(input: {
  workspaceId: string;
  workflowId: string;
  document: JsonValue;
  status: "draft" | "published";
}): Promise<void> {
  const last = await getDb()
    .orm.public.WorkflowVersion.select("number")
    .where({ workflowId: input.workflowId })
    .orderBy((v) => v.number.desc())
    .first();
  await getDb()
    .orm.public.WorkflowVersion.select("id")
    .create({
      workspaceId: input.workspaceId,
      workflowId: input.workflowId,
      number: (last?.number ?? 0) + 1,
      document: input.document,
      status: input.status,
    });
}

export async function listWorkflowVersions(
  workspaceId: string,
  workflowId: string,
): Promise<WorkflowVersionRecord[]> {
  const rows = await getDb()
    .orm.public.WorkflowVersion.select(
      "id",
      "number",
      "document",
      "status",
      "createdAt",
    )
    .where({ workspaceId, workflowId })
    .orderBy((v) => v.number.desc())
    .limit(10)
    .all();
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    document: row.document,
    status: row.status,
    createdAt: row.createdAt.toString(),
  }));
}

// ---------------------------------------------------------------------------
// Folders

export async function listWorkflowFolders(
  workspaceId: string,
): Promise<WorkflowFolderRecord[]> {
  const rows = await getDb()
    .orm.public.WorkflowFolder.select("id", "name", "createdAt")
    .where({ workspaceId })
    .orderBy((f) => f.name.asc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toString(),
  }));
}

export async function createWorkflowFolder(
  workspaceId: string,
  name: string,
): Promise<WorkflowFolderRecord> {
  const row = await getDb()
    .orm.public.WorkflowFolder.select("id", "name", "createdAt")
    .create({ workspaceId, name: asVarchar<120>(name) });
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toString(),
  };
}

export async function deleteWorkflowFolder(
  workspaceId: string,
  id: string,
): Promise<"ok" | "not_found" | "in_use"> {
  const row = await getDb()
    .orm.public.WorkflowFolder.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return "not_found";
  const workflows = await getDb()
    .orm.public.Workflow.select("id")
    .where({ folderId: id, workspaceId })
    .limit(1)
    .all();
  if (workflows.length > 0) return "in_use";
  await getDb()
    .orm.public.WorkflowFolder.select("id")
    .where({ id, workspaceId })
    .delete();
  return "ok";
}

// ---------------------------------------------------------------------------
// Enrollments, runs and logs

export async function createEnrollment(input: {
  id: string;
  workspaceId: string;
  workflowId: string;
  contactKey: string;
}): Promise<WorkflowEnrollmentRecord> {
  const enrollments = getDb().orm.public.WorkflowEnrollment.select(
    "id",
    "workspaceId",
    "workflowId",
    "contactKey",
    "status",
    "startedAt",
    "finishedAt",
  );
  const existing = await enrollments
    .where({
      id: input.id,
      workspaceId: input.workspaceId,
      workflowId: input.workflowId,
    })
    .first();
  const row =
    existing ??
    (await enrollments.create({
      id: input.id,
      workspaceId: input.workspaceId,
      workflowId: input.workflowId,
      contactKey: asVarchar<200>(input.contactKey),
      status: "active",
    }));
  return {
    ...row,
    startedAt: row.startedAt.toString(),
    finishedAt: row.finishedAt ? row.finishedAt.toString() : null,
  };
}

export async function setEnrollmentStatus(
  workspaceId: string,
  id: string,
  status: "active" | "completed" | "stopped",
  runner: Pick<Tx, "orm"> = getDb(),
): Promise<void> {
  await runner.orm.public.WorkflowEnrollment.select("id")
    .where({ id, workspaceId })
    .update({
      status,
      finishedAt: status === "active" ? null : Temporal.Now.instant(),
    });
}

export async function listEnrollments(
  workspaceId: string,
  workflowId: string,
  page: number,
  pageSize: number,
): Promise<{ items: WorkflowEnrollmentRecord[]; total: number }> {
  const rows = await getDb()
    .orm.public.WorkflowEnrollment.select(
      "id",
      "workspaceId",
      "workflowId",
      "contactKey",
      "status",
      "startedAt",
      "finishedAt",
    )
    .where({ workspaceId, workflowId })
    .orderBy((e) => e.startedAt.desc())
    .all();
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize).map((row) => ({
      ...row,
      startedAt: row.startedAt.toString(),
      finishedAt: row.finishedAt ? row.finishedAt.toString() : null,
    })),
    total: rows.length,
  };
}

export type WorkflowRunCreate = {
  id: string;
  workspaceId: string;
  workflowId: string;
  enrollmentId: string;
  context: JsonValue;
};

export async function createRun(
  input: WorkflowRunCreate,
): Promise<WorkflowRunRecord> {
  const existing = await getRun(input.workspaceId, input.id);
  if (existing) return existing;
  const row = await getDb()
    .orm.public.WorkflowRun.select(
      "id",
      "workspaceId",
      "workflowId",
      "enrollmentId",
      "status",
      "currentStepId",
      "context",
      "revision",
      "attempts",
      "startedAt",
      "finishedAt",
    )
    .create({
      id: input.id,
      workspaceId: input.workspaceId,
      workflowId: input.workflowId,
      enrollmentId: input.enrollmentId,
      context: input.context,
      status: "running",
    });
  return { ...row, startedAt: row.startedAt.toString(), finishedAt: null };
}

export async function getRun(
  workspaceId: string,
  id: string,
): Promise<WorkflowRunRecord | null> {
  const row = await getDb()
    .orm.public.WorkflowRun.select(
      "id",
      "workspaceId",
      "workflowId",
      "enrollmentId",
      "status",
      "currentStepId",
      "context",
      "revision",
      "attempts",
      "startedAt",
      "finishedAt",
    )
    .where({ id, workspaceId })
    .first();
  return row
    ? {
        ...row,
        startedAt: row.startedAt.toString(),
        finishedAt: row.finishedAt ? row.finishedAt.toString() : null,
      }
    : null;
}

export async function updateRun(
  workspaceId: string,
  id: string,
  revision: number,
  input: {
    status?: "running" | "waiting" | "completed" | "failed" | "stopped";
    currentStepId?: string | null;
    context?: JsonValue;
    finished?: boolean;
    reopened?: boolean;
  },
  runner: Pick<Tx, "orm"> = getDb(),
): Promise<WorkflowRunRecord | null> {
  const row = await runner.orm.public.WorkflowRun.select(
    "id",
    "workspaceId",
    "workflowId",
    "enrollmentId",
    "status",
    "currentStepId",
    "context",
    "revision",
    "attempts",
    "startedAt",
    "finishedAt",
  )
    .where({ id, workspaceId, revision })
    .update({
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.currentStepId !== undefined
        ? { currentStepId: input.currentStepId }
        : {}),
      ...(input.context !== undefined ? { context: input.context } : {}),
      ...(input.finished ? { finishedAt: Temporal.Now.instant() } : {}),
      ...(input.reopened ? { finishedAt: null } : {}),
      revision: revision + 1,
    });
  return row
    ? {
        ...row,
        startedAt: row.startedAt.toString(),
        finishedAt: row.finishedAt ? row.finishedAt.toString() : null,
      }
    : null;
}

export type WorkflowLogInsert = {
  workspaceId: string;
  workflowId: string;
  runId: string;
  stepId: string | null;
  stepName: string;
  status: "ran" | "skipped" | "failed" | "waiting";
  message: string;
  durationMs?: number;
  attempt?: number;
};

export async function createLog(input: WorkflowLogInsert): Promise<void> {
  await getDb()
    .orm.public.WorkflowLog.select("id")
    .create({
      workspaceId: input.workspaceId,
      workflowId: input.workflowId,
      runId: input.runId,
      stepId: input.stepId,
      stepName: asVarchar<160>(input.stepName),
      status: input.status,
      message: asVarchar<500>(input.message.slice(0, 500)),
      ...(input.durationMs !== undefined
        ? { durationMs: input.durationMs }
        : {}),
      ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
    });
}

export async function listLogs(
  workspaceId: string,
  workflowId: string,
  page: number,
  pageSize: number,
  runId?: string,
): Promise<{ items: WorkflowLogRecord[]; total: number }> {
  const db = getDb();
  const offset = (page - 1) * pageSize;
  const runIdFilter = runId ?? "";
  const snapshot = db.raw
    .sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`
    .affectedCount()
    .build();
  const count = db.raw.sql`
    SELECT count(*) AS total FROM workflow_logs
    WHERE workspace_id = ${workspaceId}::uuid
      AND workflow_id = ${workflowId}::uuid
      AND (NULLIF(${runIdFilter}, '')::uuid IS NULL
        OR run_id = NULLIF(${runIdFilter}, '')::uuid)`
    .returnsRow({ total: "pg/int8number@1" })
    .build();
  const result = await db.transaction(async (tx) => {
    await tx.execute(snapshot);
    const [{ total } = { total: 0 }] = await tx.query(count);
    if (offset >= total) return { rows: [], total };

    const rows = await tx.orm.public.WorkflowLog.select(
      "id",
      "workspaceId",
      "workflowId",
      "runId",
      "stepId",
      "stepName",
      "status",
      "message",
      "createdAt",
      "durationMs",
      "attempt",
    )
      .where({ workspaceId, workflowId, ...(runId ? { runId } : {}) })
      .orderBy([(log) => log.createdAt.desc(), (log) => log.id.desc()])
      .limit(pageSize)
      .offset(offset)
      .all();

    return { rows, total };
  });

  return {
    items: result.rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toString(),
    })),
    total: result.total,
  };
}

export async function getWorkflowRunStatus(
  workspaceId: string,
  workflowId: string,
): Promise<WorkflowRunStatusRecord> {
  const db = getDb();
  const runQuery = db.raw.sql`
    SELECT
      COALESCE(
        (
          SELECT id FROM workflow_enrollments
          WHERE workspace_id = ${workspaceId}::uuid
            AND workflow_id = ${workflowId}::uuid
            AND status = 'active'
          ORDER BY started_at DESC, id DESC
          LIMIT 1
        ),
        (
          SELECT id FROM workflow_runs
          WHERE workspace_id = ${workspaceId}::uuid
            AND workflow_id = ${workflowId}::uuid
          ORDER BY started_at DESC, id DESC
          LIMIT 1
        )
      ) AS "runId",
      EXISTS (
        SELECT 1 FROM workflow_enrollments
        WHERE workspace_id = ${workspaceId}::uuid
          AND workflow_id = ${workflowId}::uuid
          AND status = 'active'
      )::text AS "isRunning"`
    .returnsRow({
      runId: { codecId: "pg/uuid@1", nullable: true },
      isRunning: "pg/text@1",
    })
    .build();
  const [runStatus] = await db.runtime().query(runQuery);
  const runId = runStatus?.runId ?? null;
  const isRunning = runStatus?.isRunning === "true";
  if (!runId) {
    return { runId, isRunning, latestLogs: [], steps: [] };
  }
  const fields = [
    "id",
    "workspaceId",
    "workflowId",
    "runId",
    "stepId",
    "stepName",
    "status",
    "message",
    "createdAt",
    "durationMs",
    "attempt",
  ] as const;
  const latestLogs = await db.orm.public.WorkflowLog.select(...fields)
    .where({ workspaceId, workflowId, runId })
    .orderBy([(log) => log.createdAt.desc(), (log) => log.id.desc()])
    .limit(100)
    .all();
  const stepStatusQuery = db.raw.sql`
    SELECT DISTINCT ON (step_id)
      id,
      workspace_id AS "workspaceId",
      workflow_id AS "workflowId",
      run_id AS "runId",
      step_id AS "stepId",
      step_name::text AS "stepName",
      status::text AS status,
      message::text AS message,
      created_at::text AS "createdAt",
      duration_ms AS "durationMs",
      attempt
    FROM workflow_logs
    WHERE workspace_id = ${workspaceId}::uuid
      AND workflow_id = ${workflowId}::uuid
      AND run_id = ${runId}::uuid
      AND step_id IS NOT NULL
    ORDER BY step_id, created_at DESC, id DESC
    LIMIT 300`
    .returnsRow({
      id: "pg/uuid@1",
      workspaceId: "pg/uuid@1",
      workflowId: "pg/uuid@1",
      runId: "pg/uuid@1",
      stepId: "pg/uuid@1",
      stepName: "pg/text@1",
      status: "pg/text@1",
      message: "pg/text@1",
      createdAt: "pg/text@1",
      durationMs: { codecId: "pg/int4@1", nullable: true },
      attempt: { codecId: "pg/int4@1", nullable: true },
    })
    .build();
  const stepRows = await db.runtime().query(stepStatusQuery);

  return {
    runId,
    isRunning,
    latestLogs: latestLogs.map((log) => ({
      ...log,
      createdAt: log.createdAt.toString(),
    })),
    steps: stepRows.map((step) => ({
      ...step,
      status: step.status as WorkflowLogRecord["status"],
    })),
  };
}

export async function countWorkflowLogs(
  workspaceId: string,
  workflowIds: readonly string[],
): Promise<{ total: number; failed: number }> {
  if (workflowIds.length === 0) return { total: 0, failed: 0 };

  const db = getDb();
  const query = db.raw.sql`
    SELECT count(*) AS total,
           count(*) FILTER (WHERE status = 'failed') AS failed
    FROM workflow_logs
    WHERE workspace_id = ${workspaceId}::uuid
      AND workflow_id = ANY(string_to_array(${workflowIds.join(",")}, ',')::uuid[])`
    .returnsRow({
      total: "pg/int8number@1",
      failed: "pg/int8number@1",
    })
    .build();
  const [counts = { total: 0, failed: 0 }] = await db.runtime().query(query);
  return counts;
}

// ---------------------------------------------------------------------------
// Durable job queue

export type WorkflowJobInsert = {
  workspaceId: string;
  workflowId: string;
  enrollmentId: string | null;
  runId: string | null;
  kind: "enroll" | "execute" | "wait";
  payload: JsonValue;
  idempotencyKey: string;
  runAt?: Temporal.Instant;
};

/** Inserts a job; a duplicate idempotency key is a no-op (idempotent enqueue). */
export async function enqueueWorkflowJob(
  input: WorkflowJobInsert,
): Promise<{ id: string; duplicate: boolean }> {
  try {
    const row = await getDb()
      .orm.public.WorkflowJob.select("id", "idempotencyKey")
      .create({
        workspaceId: input.workspaceId,
        workflowId: input.workflowId,
        enrollmentId: input.enrollmentId,
        runId: input.runId,
        kind: input.kind,
        payload: input.payload,
        idempotencyKey: input.idempotencyKey,
        status: "queued",
        ...(input.runAt ? { runAt: input.runAt } : {}),
      });
    return { id: row.id, duplicate: false };
  } catch (error) {
    if (isUniqueViolation(error, "workflow_jobs_idempotency_key_key")) {
      return { id: "", duplicate: true };
    }
    throw error;
  }
}

/** A running job's runAt is its lease deadline, not its original schedule. */
export async function claimWorkflowJobs(
  limit: number,
): Promise<WorkflowJobRecord[]> {
  return getDb().transaction(async (tx) => {
    const now = Temporal.Now.instant();
    const leaseUntil = now.add({ minutes: 30 });
    const due = await tx.orm.public.WorkflowJob.select(
      "id",
      "workspaceId",
      "workflowId",
      "enrollmentId",
      "runId",
      "kind",
      "payload",
      "idempotencyKey",
      "status",
      "attempts",
      "runAt",
      "revision",
      "error",
      "createdAt",
      "completedAt",
    )
      .where((job) =>
        and(job.status.in(["queued", "running"]), job.runAt.lte(now)),
      )
      .orderBy([(job) => job.runAt.asc(), (job) => job.id.asc()])
      .limit(limit)
      .all();
    const claimed: WorkflowJobRecord[] = [];
    for (const row of due) {
      const claim = tx.orm.public.WorkflowJob.select("id", "revision").where({
        id: row.id,
        workspaceId: row.workspaceId,
        status: row.status,
        revision: row.revision,
      });
      if (row.attempts >= 5) {
        await claim.update({
          status: "failed",
          completedAt: now,
          error: "Workflow job exhausted its attempts",
        });
        continue;
      }
      const updated = await claim.update({
        status: "running",
        attempts: row.attempts + 1,
        revision: row.revision + 1,
        runAt: leaseUntil,
      });
      if (updated) {
        claimed.push({
          ...row,
          status: "running",
          attempts: row.attempts + 1,
          revision: row.revision + 1,
          runAt: leaseUntil.toString(),
          createdAt: row.createdAt.toString(),
          completedAt: row.completedAt ? row.completedAt.toString() : null,
        });
      }
    }
    return claimed;
  });
}

export async function completeWorkflowJob(
  workspaceId: string,
  id: string,
  revision: number,
): Promise<void> {
  await getDb()
    .orm.public.WorkflowJob.select("id")
    .where({ id, workspaceId, revision, status: "running" })
    .update({ status: "completed", completedAt: Temporal.Now.instant() });
}

/** Commit the cursor and its continuation together, owned by the current lease. */
export function finishWorkflowStep(input: {
  job: WorkflowJobRecord;
  runId: string;
  revision: number;
  patch: Parameters<typeof updateRun>[3];
  next?: WorkflowJobInsert;
}): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const { job, runId, revision, patch, next } = input;
    const claimed = await tx.orm.public.WorkflowJob.select("id")
      .where({
        id: job.id,
        workspaceId: job.workspaceId,
        revision: job.revision,
        status: "running",
      })
      .update({ status: "completed", completedAt: Temporal.Now.instant() });
    if (!claimed) return false;
    const run = await updateRun(job.workspaceId, runId, revision, patch, tx);
    if (!run)
      throw new Error("Workflow run changed before the step could finish");
    if (next) {
      const existing = await tx.orm.public.WorkflowJob.select("id")
        .where({
          workspaceId: job.workspaceId,
          idempotencyKey: next.idempotencyKey,
        })
        .first();
      if (!existing)
        await tx.orm.public.WorkflowJob.select("id").create({
          ...next,
          status: "queued",
        });
    } else if (
      run.enrollmentId &&
      (run.status === "completed" || run.status === "failed")
    ) {
      await setEnrollmentStatus(
        job.workspaceId,
        run.enrollmentId,
        run.status === "completed" ? "completed" : "stopped",
        tx,
      );
    }
    return true;
  });
}

export const WORKFLOW_JOB_MAX_ATTEMPTS = 5;
/** Full message and stack; stored as text so a failed run stays debuggable. */
const JOB_ERROR_MAX_LENGTH = 8_000;

/**
 * Returns false when the claim was lost, so a stale worker can't retry. A
 * `permanent` failure (bad configuration, blocked address) is terminal on the
 * first attempt; anything else retries until the attempt budget is spent.
 */
export async function failWorkflowJob(
  workspaceId: string,
  id: string,
  revision: number,
  error: string,
  retryAt: Temporal.Instant,
  permanent = false,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.WorkflowJob.select("id", "attempts")
    .where({ id, workspaceId, revision, status: "running" })
    .first();
  if (!row) return false;
  const text = error.slice(0, JOB_ERROR_MAX_LENGTH);
  if (permanent || row.attempts >= WORKFLOW_JOB_MAX_ATTEMPTS) {
    await getDb()
      .orm.public.WorkflowJob.select("id")
      .where({ id, workspaceId, revision, status: "running" })
      .update({
        status: "failed",
        error: text,
        completedAt: Temporal.Now.instant(),
      });
    return true;
  }
  await getDb()
    .orm.public.WorkflowJob.select("id")
    .where({ id, workspaceId, revision, status: "running" })
    .update({ status: "queued", error: text, runAt: retryAt });
  return true;
}

export type WorkflowRunFailure = {
  message: string;
  attempts: number;
  failedAt: string;
};

/** The most recent failed job for a run: its error text (with stack) and attempts. */
export async function getWorkflowRunFailure(
  workspaceId: string,
  runId: string,
): Promise<WorkflowRunFailure | null> {
  const row = await getDb()
    .orm.public.WorkflowJob.select("error", "attempts", "completedAt")
    .where({ workspaceId, runId, status: "failed" })
    .orderBy((job) => job.completedAt.desc())
    .first();
  if (!row) return null;
  return {
    message: row.error ?? "The step failed without a message.",
    attempts: row.attempts,
    failedAt: row.completedAt ? row.completedAt.toString() : "",
  };
}

/**
 * Requeues a failed run's job and reopens the run and its enrollment, with the
 * attempt budget reset. Guarded by the run revision, so a concurrent reopen or
 * a run that already moved on is a no-op.
 */
export async function retryFailedWorkflowRun(
  workspaceId: string,
  runId: string,
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const run = await tx.orm.public.WorkflowRun.select(
      "id",
      "status",
      "revision",
      "enrollmentId",
    )
      .where({ id: runId, workspaceId, status: "failed" })
      .first();
    if (!run) return false;
    const requeued = await tx.orm.public.WorkflowJob.select("id")
      .where({ workspaceId, runId, status: "failed" })
      .update({
        status: "queued",
        attempts: 0,
        error: null,
        completedAt: null,
        runAt: Temporal.Now.instant(),
      });
    if (!requeued) return false;
    const reopened = await updateRun(
      workspaceId,
      runId,
      run.revision,
      { status: "running", reopened: true },
      tx,
    );
    if (!reopened) {
      throw new Error("Workflow run changed before it could be retried");
    }
    await setEnrollmentStatus(workspaceId, run.enrollmentId, "active", tx);
    return true;
  });
}

export async function getStepResult(
  workspaceId: string,
  runId: string,
  stepId: string,
  idempotencyKey: string,
): Promise<JsonValue | null> {
  const row = await getDb()
    .orm.public.WorkflowStepResult.select("output")
    .where({ workspaceId, runId, stepId, idempotencyKey })
    .first();
  return row ? (row.output as JsonValue) : null;
}

export async function recordStepResult(input: {
  workspaceId: string;
  runId: string;
  stepId: string;
  idempotencyKey: string;
  output: JsonValue;
}): Promise<void> {
  try {
    await getDb().orm.public.WorkflowStepResult.select("id").create(input);
  } catch (error) {
    if (
      !isUniqueViolation(
        error,
        "workflow_step_results_run_id_step_id_idempotency_key_key",
      )
    ) {
      throw error;
    }
  }
}
