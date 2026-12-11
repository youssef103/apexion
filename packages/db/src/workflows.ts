import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { and, or } from "@prisma/orm-postgres/orm-client";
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
  needsReview: boolean;
  deletedAt: string | null;
  createdByUserId: string | null;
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

export function isWorkflowRunFinished(
  status: WorkflowRunRecord["status"],
): boolean {
  switch (status) {
    case "completed":
    case "failed":
    case "stopped":
      return true;
    case "running":
    case "waiting":
      return false;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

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
  "needsReview",
  "deletedAt",
  "createdByUserId",
  "document",
  "version",
  "publishedVersion",
  "revision",
  "createdAt",
  "updatedAt",
] as const;

type WorkflowRow = Omit<
  WorkflowRecord,
  "createdAt" | "updatedAt" | "deletedAt"
> & {
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
  deletedAt: { toString(): string } | null;
};

function toWorkflow(row: WorkflowRow): WorkflowRecord {
  return {
    ...row,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
    deletedAt: row.deletedAt?.toString() ?? null,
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
  autosaveIntroSeen: boolean;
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
  "autosaveIntroSeen",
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
      ...(update.autosaveIntroSeen !== undefined
        ? { autosaveIntroSeen: update.autosaveIntroSeen }
        : {}),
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

export type WorkflowListView = "all" | "needsReview" | "deleted";

async function unfilteredWorkflowPage(
  scope: { workspaceId: string; folderId: string | null },
  view: WorkflowListView,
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
      AND folder_id IS NOT DISTINCT FROM NULLIF(${scope.folderId ?? ""}, '')::uuid
      AND (
        (${view} = 'all' AND deleted_at IS NULL)
        OR (${view} = 'needsReview' AND deleted_at IS NULL AND needs_review)
        OR (${view} = 'deleted' AND deleted_at IS NOT NULL)
      )`
    .returnsRow({ total: "pg/int8number@1" })
    .build();
  return db.transaction(async (tx) => {
    await tx.execute(snapshot);
    const [{ total } = { total: 0 }] = await tx.query(count);
    if (offset >= total) return { page: [], total };

    const page = await tx.orm.public.Workflow.select(...workflowFields)
      .where((workflow) => {
        const folder =
          scope.folderId === null
            ? workflow.folderId.isNull()
            : workflow.folderId.eq(scope.folderId);
        switch (view) {
          case "all":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNull(),
            );
          case "needsReview":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNull(),
              workflow.needsReview.eq(true),
            );
          case "deleted":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNotNull(),
            );
        }
      })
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
    view?: WorkflowListView;
  },
): Promise<{ items: WorkflowSummaryWithCounts[]; total: number }> {
  const scope = { workspaceId, folderId: input.folderId };
  const view = input.view ?? "all";
  const search = input.search.trim().toLowerCase();
  const start = (input.page - 1) * input.pageSize;
  let page: WorkflowRow[];
  let total: number;
  if (search) {
    const rows = await getDb()
      .orm.public.Workflow.select(...workflowFields)
      .where((workflow) => {
        const folder =
          scope.folderId === null
            ? workflow.folderId.isNull()
            : workflow.folderId.eq(scope.folderId);
        switch (view) {
          case "all":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNull(),
            );
          case "needsReview":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNull(),
              workflow.needsReview.eq(true),
            );
          case "deleted":
            return and(
              workflow.workspaceId.eq(scope.workspaceId),
              folder,
              workflow.deletedAt.isNotNull(),
            );
        }
      })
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
      view,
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
    .where({ id, deletedAt: null })
    .first();
  return row ? toWorkflow(row as WorkflowRow) : null;
}

export async function getWorkflow(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const row = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId, deletedAt: null })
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
  input: {
    name: string;
    folderId: string | null;
    document: JsonValue;
    needsReview: boolean;
    createdByUserId: string;
  },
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
      needsReview: input.needsReview,
      createdByUserId: input.createdByUserId,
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
    .where({ id, workspaceId, revision, deletedAt: null })
    .update({
      ...(input.name !== undefined ? { name: asVarchar<200>(input.name) } : {}),
      ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
      ...(input.document !== undefined ? { document: input.document } : {}),
      ...(input.bumpVersion ? { version: revision + 1 } : {}),
      revision: revision + 1,
    });
  return row ? toWorkflow(row as WorkflowRow) : null;
}

export async function approveWorkflow(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const updated = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId, deletedAt: null, needsReview: true })
    .update({ needsReview: false });
  if (updated) return toWorkflow(updated as WorkflowRow);
  return getWorkflow(workspaceId, id);
}

export async function submitWorkflowForReview(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const updated = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({
      id,
      workspaceId,
      deletedAt: null,
      status: "draft",
      needsReview: false,
    })
    .update({ needsReview: true });
  return updated
    ? toWorkflow(updated as WorkflowRow)
    : getWorkflow(workspaceId, id);
}

/** Moves a workflow to trash without deleting its graph or execution history. */
export async function trashWorkflow(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const current = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId })
    .first();
  if (!current) return null;
  if (current.deletedAt) return toWorkflow(current as WorkflowRow);

  const updated = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId, deletedAt: null })
    .update({
      deletedAt: Temporal.Now.instant(),
    });
  if (updated) return toWorkflow(updated as WorkflowRow);
  const latest = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId })
    .first();
  return latest ? toWorkflow(latest as WorkflowRow) : null;
}

/** Restores a trashed workflow without changing its publication or review state. */
export async function restoreWorkflow(
  workspaceId: string,
  id: string,
): Promise<WorkflowRecord | null> {
  const current = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where({ id, workspaceId })
    .first();
  if (!current) return null;
  if (!current.deletedAt) return toWorkflow(current as WorkflowRow);

  const updated = await getDb()
    .orm.public.Workflow.select(...workflowFields)
    .where((workflow) =>
      and(
        workflow.id.eq(id),
        workflow.workspaceId.eq(workspaceId),
        workflow.deletedAt.isNotNull(),
        workflow.revision.eq(current.revision),
      ),
    )
    .update({ deletedAt: null, revision: current.revision + 1 });
  if (updated) return toWorkflow(updated as WorkflowRow);
  return getWorkflow(workspaceId, id);
}

export type PublishedWorkflow = {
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
        .where({ id, workspaceId, status: "published", deletedAt: null })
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
    .where({ workspaceId, status: "published", deletedAt: null })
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
      .where({ id, workspaceId, revision: current.revision, deletedAt: null })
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

/**
 * Returns a published workflow to draft. Published snapshots are kept for
 * history; dispatch only reads workflows whose status is `published`.
 */
export async function unpublishWorkflow(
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
    if (current.status === "draft") {
      return { record: toWorkflow(current), conflict: false };
    }
    const updated = await tx.orm.public.Workflow.select(...workflowFields)
      .where({ id, workspaceId, revision: current.revision, deletedAt: null })
      .update({
        status: "draft",
        revision: current.revision + 1,
      });
    if (!updated) return { record: null, conflict: true };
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
    /** Reopens a failed run for a retry, which starts its time budget again. */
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
      ...(input.reopened
        ? { finishedAt: null, startedAt: Temporal.Now.instant() }
        : {}),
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

  const stepNames = await workflowStepNames(
    workspaceId,
    workflowId,
    result.rows.some((row) => row.stepName === "Step" && row.stepId !== null),
  );
  return {
    items: result.rows.map((row) => ({
      ...row,
      stepName:
        row.stepName === "Step" && row.stepId
          ? (stepNames.get(row.stepId) ?? row.stepName)
          : row.stepName,
      createdAt: row.createdAt.toString(),
    })),
    total: result.total,
  };
}

type WorkflowDocumentWithNodes = {
  nodes?: Array<{ id?: string; name?: string }>;
};

/** Repairs legacy log rows that were written before job payloads carried names. */
async function workflowStepNames(
  workspaceId: string,
  workflowId: string,
  needed: boolean,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!needed) return names;
  const snapshots = await listSnapshots(workspaceId, workflowId);
  for (const snapshot of snapshots) {
    const document = snapshot.document as WorkflowDocumentWithNodes;
    for (const node of document.nodes ?? []) {
      if (node.id && node.name) names.set(node.id, node.name);
    }
  }
  return names;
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
  const stepNames = await workflowStepNames(
    workspaceId,
    workflowId,
    latestLogs.some((log) => log.stepName === "Step" && log.stepId !== null) ||
      stepRows.some((step) => step.stepName === "Step"),
  );

  return {
    runId,
    isRunning,
    latestLogs: latestLogs.map((log) => ({
      ...log,
      stepName:
        log.stepName === "Step" && log.stepId
          ? (stepNames.get(log.stepId) ?? log.stepName)
          : log.stepName,
      createdAt: log.createdAt.toString(),
    })),
    steps: stepRows.map((step) => ({
      ...step,
      stepName:
        step.stepName === "Step"
          ? (stepNames.get(step.stepId) ?? step.stepName)
          : step.stepName,
      status: step.status as WorkflowLogRecord["status"],
    })),
  };
}

/** How many runs reached each step, and how many failed there, lately. */
export async function getWorkflowStepStats(
  workspaceId: string,
  workflowId: string,
  days: number,
): Promise<Array<{ stepId: string; ran: number; failed: number }>> {
  const db = getDb();
  const query = db.raw.sql`
    SELECT step_id AS "stepId",
           count(DISTINCT run_id) FILTER (WHERE status = 'ran') AS ran,
           count(DISTINCT run_id) FILTER (WHERE status = 'failed') AS failed
    FROM workflow_logs
    WHERE workspace_id = ${workspaceId}::uuid
      AND workflow_id = ${workflowId}::uuid
      AND step_id IS NOT NULL
      AND created_at >= now() - make_interval(days => ${days}::int)
    GROUP BY step_id`
    .returnsRow({
      stepId: "pg/uuid@1",
      ran: "pg/int8number@1",
      failed: "pg/int8number@1",
    })
    .build();
  return db.runtime().query(query);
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

/** When the next queued job becomes due, or null when no job is queued. */
export async function nextQueuedWorkflowJobAt(): Promise<string | null> {
  const row = await getDb()
    .orm.public.WorkflowJob.select("runAt")
    .where({ status: "queued" })
    .orderBy((job) => job.runAt.asc())
    .limit(1)
    .first();
  return row ? row.runAt.toString() : null;
}

/**
 * A running job's runAt is its lease deadline, not its original schedule. The
 * lease is a few times the longest step, so a job whose worker dies is picked
 * up again after minutes instead of after half an hour.
 */
export const WORKFLOW_JOB_LEASE_MS = 5 * 60_000;

export async function claimWorkflowJobs(
  limit: number,
): Promise<WorkflowJobRecord[]> {
  return getDb().transaction(async (tx) => {
    const now = Temporal.Now.instant();
    const leaseUntil = now.add({ milliseconds: WORKFLOW_JOB_LEASE_MS });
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
      if (row.attempts >= WORKFLOW_JOB_MAX_ATTEMPTS) {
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
 * first attempt; anything else retries until `maxAttempts` is spent.
 */
export async function failWorkflowJob(
  workspaceId: string,
  id: string,
  revision: number,
  error: string,
  retryAt: Temporal.Instant,
  permanent = false,
  maxAttempts = WORKFLOW_JOB_MAX_ATTEMPTS,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.WorkflowJob.select("id", "attempts")
    .where({ id, workspaceId, revision, status: "running" })
    .first();
  if (!row) return false;
  const text = error.slice(0, JOB_ERROR_MAX_LENGTH);
  if (permanent || row.attempts >= maxAttempts) {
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

const runFields = [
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
] as const;

type RunRow = Omit<WorkflowRunRecord, "startedAt" | "finishedAt"> & {
  startedAt: { toString(): string };
  finishedAt: { toString(): string } | null;
};

function toRunRecord(row: RunRow): WorkflowRunRecord {
  return {
    ...row,
    startedAt: row.startedAt.toString(),
    finishedAt: row.finishedAt ? row.finishedAt.toString() : null,
  };
}

/**
 * Ends an active run on the owner's request and drops the jobs it had pending.
 * A run and its enrollment share an id. Returns the stopped run, or null when
 * the run had already finished.
 */
export async function stopWorkflowRun(
  workspaceId: string,
  runId: string,
): Promise<WorkflowRunRecord | null> {
  return getDb().transaction(async (tx) => {
    const run = await tx.orm.public.WorkflowRun.select(...runFields)
      .where({ id: runId, workspaceId })
      .first();
    if (!run || isWorkflowRunFinished(run.status)) return null;
    const stopped = await updateRun(
      workspaceId,
      run.id,
      run.revision,
      { status: "stopped", finished: true },
      tx,
    );
    if (!stopped) return null;
    await tx.orm.public.WorkflowJob.select("id")
      .where({ workspaceId, runId, status: "queued" })
      .delete();
    if (run.enrollmentId) {
      await setEnrollmentStatus(workspaceId, run.enrollmentId, "stopped", tx);
    }
    return stopped;
  });
}

/**
 * Unfinished runs that have no pending job and whose last job settled before
 * `idleSince`. Nothing moves such a run again on its own, so the worker ends it.
 * An enrollment job counts as pending for the run it will create.
 */
export async function listStalledWorkflowRuns(
  idleSince: Temporal.Instant,
): Promise<WorkflowRunRecord[]> {
  const db = getDb();
  const unfinished = await db.orm.public.WorkflowRun.select(...runFields)
    .where((run) => run.status.in(["running", "waiting"]))
    .orderBy((run) => run.startedAt.asc())
    .limit(500)
    .all();
  if (unfinished.length === 0) return [];
  const ids = unfinished.map((run) => run.id);
  const jobs = await db.orm.public.WorkflowJob.select(
    "id",
    "runId",
    "status",
    "completedAt",
  )
    .where((job) => or(job.runId.in(ids), job.id.in(ids)))
    .all();

  const pending = new Set<string>();
  const recentlySettled = new Set<string>();
  for (const job of jobs) {
    const runId = job.runId ?? job.id;
    if (job.status === "queued" || job.status === "running") {
      pending.add(runId);
    } else if (
      job.completedAt &&
      job.completedAt.epochMilliseconds >= idleSince.epochMilliseconds
    ) {
      recentlySettled.add(runId);
    }
  }
  return unfinished
    .filter((run) => !pending.has(run.id) && !recentlySettled.has(run.id))
    .map((run) => toRunRecord(run as RunRow));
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

/**
 * One page of a daily enrollment scan. Rows are ordered, so a caller pages
 * with `offset` until a page comes back shorter than `limit` (default 2000).
 */
export type EnrollmentPage = { offset?: number; limit?: number };

export type DatedEnrollmentRow = {
  workspaceId: string;
  workflowId: string;
  publishedVersion: number;
  contactId: string;
  contactName: string;
  /** The trigger step that matched, so two triggers in one workflow stay apart. */
  nodeId: string;
  /** The task, or the custom field, that made today the date. */
  sourceId: string;
};

/**
 * Open tasks due on `day` (UTC, "YYYY-MM-DD") minus each task-reminder
 * trigger's `daysBefore`, one row per linked contact and published workflow.
 */
export async function listTaskReminderEnrollments(
  day: string,
  page: EnrollmentPage = {},
): Promise<DatedEnrollmentRow[]> {
  const db = getDb();
  const query = db.raw.sql`
    SELECT w.workspace_id AS "workspaceId",
           w.id AS "workflowId",
           w.published_version AS "publishedVersion",
           c.id AS "contactId",
           c.name::text AS "contactName",
           (n.node ->> 'id') AS "nodeId",
           t.id AS "sourceId"
    FROM workflows w
    JOIN workflow_snapshots s
      ON s.workflow_id = w.id AND s.version = w.published_version
    CROSS JOIN LATERAL jsonb_array_elements(s.document -> 'nodes') AS n(node)
    JOIN crm_tasks t ON t.workspace_id = w.workspace_id
    JOIN crm_task_contacts tc ON tc.task_id = t.id
    JOIN crm_contacts c ON c.id = tc.contact_id AND c.workspace_id = w.workspace_id
    WHERE w.status::text = 'published'
      AND w.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND n.node ->> 'type' = 'trigger'
      AND n.node ->> 'kind' = 'taskReminder'
      AND t.done_at IS NULL
      AND t.due_at IS NOT NULL
      AND (t.due_at AT TIME ZONE 'UTC')::date
        = ${day}::date + (
          CASE WHEN n.node -> 'config' ->> 'daysBefore' ~ '^[0-9]{1,3}$'
            THEN (n.node -> 'config' ->> 'daysBefore')::int ELSE 0 END
        )
    ORDER BY w.workspace_id, w.id, t.id, c.id
    LIMIT ${page.limit ?? 2000}::int OFFSET ${page.offset ?? 0}::int`
    .returnsRow({
      workspaceId: "pg/uuid@1",
      workflowId: "pg/uuid@1",
      publishedVersion: "pg/int4@1",
      contactId: "pg/uuid@1",
      contactName: "pg/text@1",
      nodeId: "pg/text@1",
      sourceId: "pg/uuid@1",
    })
    .build();
  return db.runtime().query(query);
}

/**
 * Contacts whose custom Date field (named by the trigger's `fieldSlug`) is
 * `day` plus the trigger's `daysBefore`. Values are stored as ISO dates.
 */
export async function listCustomDateEnrollments(
  day: string,
  page: EnrollmentPage = {},
): Promise<DatedEnrollmentRow[]> {
  const db = getDb();
  const query = db.raw.sql`
    SELECT w.workspace_id AS "workspaceId",
           w.id AS "workflowId",
           w.published_version AS "publishedVersion",
           c.id AS "contactId",
           c.name::text AS "contactName",
           (n.node ->> 'id') AS "nodeId",
           f.id AS "sourceId"
    FROM workflows w
    JOIN workflow_snapshots s
      ON s.workflow_id = w.id AND s.version = w.published_version
    CROSS JOIN LATERAL jsonb_array_elements(s.document -> 'nodes') AS n(node)
    JOIN crm_custom_fields f
      ON f.workspace_id = w.workspace_id
     AND f.slug = (n.node -> 'config' ->> 'fieldSlug')
    JOIN crm_custom_values v ON v.field_id = f.id
    JOIN crm_contacts c ON c.id = v.contact_id AND c.workspace_id = w.workspace_id
    WHERE w.status::text = 'published'
      AND w.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND n.node ->> 'type' = 'trigger'
      AND n.node ->> 'kind' = 'customDateReminder'
      AND f.type::text = 'date'
      AND f.archived_at IS NULL
      AND v.value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
      AND left(v.value, 10)
        = to_char(
            ${day}::date + (
              CASE WHEN n.node -> 'config' ->> 'daysBefore' ~ '^[0-9]{1,3}$'
                THEN (n.node -> 'config' ->> 'daysBefore')::int ELSE 0 END
            ),
            'YYYY-MM-DD'
          )
    ORDER BY w.workspace_id, w.id, f.id, c.id
    LIMIT ${page.limit ?? 2000}::int OFFSET ${page.offset ?? 0}::int`
    .returnsRow({
      workspaceId: "pg/uuid@1",
      workflowId: "pg/uuid@1",
      publishedVersion: "pg/int4@1",
      contactId: "pg/uuid@1",
      contactName: "pg/text@1",
      nodeId: "pg/text@1",
      sourceId: "pg/uuid@1",
    })
    .build();
  return db.runtime().query(query);
}

const DATED_COLUMNS = {
  workspaceId: "pg/uuid@1",
  workflowId: "pg/uuid@1",
  publishedVersion: "pg/int4@1",
  contactId: "pg/uuid@1",
  contactName: "pg/text@1",
  nodeId: "pg/text@1",
  sourceId: "pg/uuid@1",
} as const;

/**
 * Contacts carrying the tag a scheduler trigger names, for each published
 * workflow whose schedule falls on `day` (UTC): every day, the chosen weekday,
 * or the chosen day of the month. `weekday` is the English day name.
 */
export async function listSchedulerEnrollments(
  day: { weekday: string; dayOfMonth: number },
  page: EnrollmentPage = {},
): Promise<DatedEnrollmentRow[]> {
  const db = getDb();
  const query = db.raw.sql`
    SELECT w.workspace_id AS "workspaceId",
           w.id AS "workflowId",
           w.published_version AS "publishedVersion",
           c.id AS "contactId",
           c.name::text AS "contactName",
           (n.node ->> 'id') AS "nodeId",
           t.id AS "sourceId"
    FROM workflows w
    JOIN workflow_snapshots s
      ON s.workflow_id = w.id AND s.version = w.published_version
    CROSS JOIN LATERAL jsonb_array_elements(s.document -> 'nodes') AS n(node)
    JOIN crm_tags t
      ON t.workspace_id = w.workspace_id
     AND lower(t.name::text) = lower(trim(n.node -> 'config' ->> 'tag'))
    JOIN crm_contact_tags ct ON ct.tag_id = t.id
    JOIN crm_contacts c ON c.id = ct.contact_id AND c.workspace_id = w.workspace_id
    WHERE w.status::text = 'published'
      AND w.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND n.node ->> 'type' = 'trigger'
      AND n.node ->> 'kind' = 'scheduler'
      AND (
        coalesce(n.node -> 'config' ->> 'frequency', 'Daily') = 'Daily'
        OR (
          n.node -> 'config' ->> 'frequency' = 'Weekly'
          AND coalesce(n.node -> 'config' ->> 'dayOfWeek', 'Monday') = ${day.weekday}
        )
        OR (
          n.node -> 'config' ->> 'frequency' = 'Monthly'
          AND (
            CASE WHEN n.node -> 'config' ->> 'dayOfMonth' ~ '^[0-9]{1,2}$'
              THEN (n.node -> 'config' ->> 'dayOfMonth')::int ELSE 1 END
          ) = ${day.dayOfMonth}::int
        )
      )
    ORDER BY w.workspace_id, w.id, c.id
    LIMIT ${page.limit ?? 2000}::int OFFSET ${page.offset ?? 0}::int`
    .returnsRow(DATED_COLUMNS)
    .build();
  return db.runtime().query(query);
}

/**
 * Contacts whose engagement score has reached an engagement-score trigger's
 * threshold and who have not been enrolled in that workflow yet. The score is
 * computed, not stored: 5 points per message the contact sent, 10 per
 * appointment. It is worked out once per contact, set-based, and only in
 * workspaces that have such a trigger, so the cost does not grow with the
 * number of trigger steps.
 */
export async function listEngagementScoreEnrollments(
  page: EnrollmentPage = {},
): Promise<DatedEnrollmentRow[]> {
  const db = getDb();
  const query = db.raw.sql`
    WITH triggers AS (
      SELECT w.workspace_id,
             w.id AS workflow_id,
             w.published_version,
             (n.node ->> 'id') AS node_id,
             -- At least 1: a contact with no activity is never "engaged".
             GREATEST(1, CASE WHEN n.node -> 'config' ->> 'threshold' ~ '^[0-9]{1,6}$'
               THEN (n.node -> 'config' ->> 'threshold')::int ELSE 20 END)
               AS threshold
      FROM workflows w
      JOIN workflow_snapshots s
        ON s.workflow_id = w.id AND s.version = w.published_version
      CROSS JOIN LATERAL jsonb_array_elements(s.document -> 'nodes') AS n(node)
      WHERE w.status::text = 'published'
        AND w.deleted_at IS NULL
        AND n.node ->> 'type' = 'trigger'
        AND n.node ->> 'kind' = 'contactEngagementScore'
    ),
    spaces AS (SELECT DISTINCT workspace_id FROM triggers),
    sent AS (
      SELECT cv.crm_contact_id AS contact_id, count(*) AS n
      FROM conversations cv
      JOIN messages m ON m.conversation_id = cv.id
      WHERE cv.workspace_id IN (SELECT workspace_id FROM spaces)
        AND cv.crm_contact_id IS NOT NULL
        AND m.author::text = 'visitor'
      GROUP BY cv.crm_contact_id
    ),
    booked AS (
      SELECT a.contact_id, count(*) AS n
      FROM appointments a
      WHERE a.workspace_id IN (SELECT workspace_id FROM spaces)
        AND a.contact_id IS NOT NULL
      GROUP BY a.contact_id
    ),
    scores AS (
      SELECT c.id, c.workspace_id, c.name,
             5 * coalesce(sent.n, 0) + 10 * coalesce(booked.n, 0) AS score
      FROM crm_contacts c
      LEFT JOIN sent ON sent.contact_id = c.id
      LEFT JOIN booked ON booked.contact_id = c.id
      WHERE c.workspace_id IN (SELECT workspace_id FROM spaces)
        AND c.deleted_at IS NULL
        AND (sent.n IS NOT NULL OR booked.n IS NOT NULL)
    )
    SELECT t.workspace_id AS "workspaceId",
           t.workflow_id AS "workflowId",
           t.published_version AS "publishedVersion",
           sc.id AS "contactId",
           sc.name::text AS "contactName",
           t.node_id AS "nodeId",
           sc.id AS "sourceId"
    FROM triggers t
    JOIN scores sc
      ON sc.workspace_id = t.workspace_id AND sc.score >= t.threshold
    WHERE NOT EXISTS (
      SELECT 1 FROM workflow_enrollments e
      WHERE e.workflow_id = t.workflow_id AND e.contact_key = sc.id::text
    )
    ORDER BY t.workspace_id, t.workflow_id, sc.id, t.node_id
    LIMIT ${page.limit ?? 2000}::int OFFSET ${page.offset ?? 0}::int`
    .returnsRow(DATED_COLUMNS)
    .build();
  return db.runtime().query(query);
}

export type BirthdayEnrollmentRow = {
  workspaceId: string;
  workflowId: string;
  publishedVersion: number;
  contactId: string;
  contactName: string;
};

/**
 * Contacts whose birthday is one of `monthDays` ("MM-DD", UTC), paired with
 * each published workflow that has a birthday trigger in its published
 * snapshot, one page at a time; duplicate keys make a re-run harmless.
 */
export async function listBirthdayEnrollments(
  monthDays: readonly string[],
  page: EnrollmentPage = {},
): Promise<BirthdayEnrollmentRow[]> {
  const first = monthDays[0] ?? "";
  const second = monthDays[1] ?? first;
  const db = getDb();
  const query = db.raw.sql`
    SELECT w.workspace_id AS "workspaceId",
           w.id AS "workflowId",
           w.published_version AS "publishedVersion",
           c.id AS "contactId",
           c.name::text AS "contactName"
    FROM workflows w
    JOIN workflow_snapshots s
      ON s.workflow_id = w.id AND s.version = w.published_version
    JOIN crm_contacts c ON c.workspace_id = w.workspace_id
    WHERE w.status::text = 'published'
      AND w.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND c.date_of_birth IS NOT NULL
      AND s.document -> 'nodes' @> '[{"type":"trigger","kind":"birthdayReminder"}]'::jsonb
      AND to_char(c.date_of_birth AT TIME ZONE 'UTC', 'MM-DD') IN (${first}, ${second})
    ORDER BY w.workspace_id, w.id, c.id
    LIMIT ${page.limit ?? 2000}::int OFFSET ${page.offset ?? 0}::int`
    .returnsRow({
      workspaceId: "pg/uuid@1",
      workflowId: "pg/uuid@1",
      publishedVersion: "pg/int4@1",
      contactId: "pg/uuid@1",
      contactName: "pg/text@1",
    })
    .build();
  return db.runtime().query(query);
}
