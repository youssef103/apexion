import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import { MemberNotFoundError, TaskContactNotFoundError } from "./errors";
import { asVarchar } from "./varchar";
import {
  auditEditedSummary,
  changedInputKeys,
  recordAuditEvent,
  type CrmAuditEventInput,
} from "./audit";

type Instant = Temporal.Instant;

export type CrmTaskViewValue = "all" | "due_today" | "overdue" | "upcoming";

/** The task's derived status; computed at read time, never stored. */
export type CrmTaskStatusValue =
  "done" | "overdue" | "due_today" | "upcoming" | "no_due_date";

export type CrmTaskRecord = {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  /** Null while the task is open; a timestamp once completed. */
  doneAt: string | null;
  status: CrmTaskStatusValue;
  assigneeId: string | null;
  /** Snapshot of the assignee member's name at read time. */
  assigneeName: string | null;
  /** The contacts the task covers. */
  contacts: { id: string; name: string }[];
  createdAt: string;
  updatedAt: string;
};

export type CrmTaskSave = {
  title: string;
  description?: string | null;
  dueAt?: Instant | null;
  assigneeId?: string | null;
  contactIds?: readonly string[];
};

export type CrmTaskUpdate = {
  title?: string;
  description?: string | null;
  dueAt?: Instant | null;
  assigneeId?: string | null;
  contactIds?: readonly string[];
};

/** The audit event for one of this module's task writes. */
function auditInput(
  entityId: string,
  entityLabel: string,
  action: "created" | "edited" | "deleted",
  audit: { actorId: string } | undefined,
  summary?: string | null,
): CrmAuditEventInput {
  return {
    entityType: "task",
    entityId,
    entityLabel,
    action,
    summary: summary ?? null,
    ...(audit !== undefined ? { actorId: audit.actorId } : {}),
  };
}

const taskFields = [
  "id",
  "workspaceId",
  "title",
  "description",
  "dueAt",
  "doneAt",
  "assigneeId",
  "createdAt",
  "updatedAt",
] as const;

type TaskRow = {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  dueAt: { toString(): string } | null;
  doneAt: { toString(): string } | null;
  assigneeId: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toTaskRecord(
  row: TaskRow,
  contacts: { id: string; name: string }[],
  assigneeName: string | null,
): CrmTaskRecord {
  const now = Temporal.Now.instant();
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    dueAt: row.dueAt ? row.dueAt.toString() : null,
    doneAt: row.doneAt ? row.doneAt.toString() : null,
    status: deriveTaskStatus(
      row,
      now,
      now.toZonedDateTimeISO("UTC").toPlainDate(),
    ),
    assigneeId: row.assigneeId,
    assigneeName,
    contacts,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/**
 * The task's derived status at `now`: done when completed; otherwise overdue
 * when the due date passed, due-today when it falls on today (UTC), and
 * upcoming when it is still ahead. A task with no due date stays open in no
 * other bucket.
 */
function deriveTaskStatus(
  row: Pick<TaskRow, "doneAt" | "dueAt">,
  now: Instant,
  today: Temporal.PlainDate,
): CrmTaskStatusValue {
  if (row.doneAt) return "done";
  if (!row.dueAt) return "no_due_date";
  const due = Temporal.Instant.from(row.dueAt.toString());
  if (Temporal.Instant.compare(due, now) < 0) return "overdue";
  if (due.toZonedDateTimeISO("UTC").toPlainDate().equals(today)) {
    return "due_today";
  }
  return "upcoming";
}

/**
 * The workspace's tasks for one view, with their contact labels. Open tasks
 * come first, due ones before undated ones, then completed tasks (latest
 * completion first). `search` matches title or description case-insensitively.
 */
export async function listTasks(
  workspaceId: string,
  options: { view?: CrmTaskViewValue; search?: string; assignee?: string } = {},
): Promise<CrmTaskRecord[]> {
  const view = options.view ?? "all";
  const now = Temporal.Now.instant();
  const today = now.toZonedDateTimeISO("UTC").toPlainDate();
  const rows = await getDb()
    .orm.public.CrmTask.select(...taskFields)
    .where({ workspaceId })
    .orderBy((t) => t.createdAt.asc())
    .all();
  const contactsByTask = await readTaskContacts(
    workspaceId,
    rows.map((row) => row.id),
  );
  const search = options.search?.trim().toLowerCase();
  const withContacts = rows.map((row) => ({
    row,
    status: deriveTaskStatus(row, now, today),
    contacts: contactsByTask.get(row.id) ?? [],
  }));
  const assigneeNames = await readAssigneeNames(
    workspaceId,
    rows.map((row) => row.assigneeId),
  );
  return withContacts
    .filter((task) => {
      if (options.assignee && task.row.assigneeId !== options.assignee) {
        return false;
      }
      if (view === "overdue" && task.status !== "overdue") return false;
      if (view === "due_today" && task.status !== "due_today") return false;
      if (view === "upcoming" && task.status !== "upcoming") return false;
      if (search) {
        const haystack =
          `${task.row.title} ${task.row.description ?? ""}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if ((a.row.doneAt === null) !== (b.row.doneAt === null)) {
        return a.row.doneAt === null ? -1 : 1;
      }
      if (a.row.doneAt) {
        return Temporal.Instant.compare(
          Temporal.Instant.from(b.row.doneAt.toString()),
          Temporal.Instant.from(a.row.doneAt.toString()),
        );
      }
      if (a.row.dueAt && b.row.dueAt) {
        return Temporal.Instant.compare(
          Temporal.Instant.from(a.row.dueAt.toString()),
          Temporal.Instant.from(b.row.dueAt.toString()),
        );
      }
      if (a.row.dueAt !== b.row.dueAt) return a.row.dueAt === null ? 1 : -1;
      return 0;
    })
    .map((task) =>
      toTaskRecord(
        task.row,
        task.contacts,
        task.row.assigneeId
          ? (assigneeNames.get(task.row.assigneeId) ?? null)
          : null,
      ),
    );
}

export async function getTask(
  workspaceId: string,
  id: string,
): Promise<CrmTaskRecord | null> {
  const row = await readTask(workspaceId, id);
  if (!row) return null;
  const [contactsByTask, assigneeNames] = await Promise.all([
    readTaskContacts(workspaceId, [id]),
    readAssigneeNames(workspaceId, [row.assigneeId]),
  ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
  );
}

/**
 * Creates a task. The assignee and every contact must belong to the
 * workspace (`MemberNotFoundError`, `TaskContactNotFoundError`).
 */
export async function createTask(
  workspaceId: string,
  input: CrmTaskSave,
  audit?: { actorId: string },
): Promise<CrmTaskRecord> {
  const db = getDb();
  const createdId = await db.transaction(async (tx) => {
    await assertRelated(tx, workspaceId, {
      assigneeId: input.assigneeId,
      contactIds: input.contactIds,
    });
    const created = await tx.orm.public.CrmTask.select("id").create({
      workspaceId,
      title: asVarchar<200>(input.title),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
      ...(input.assigneeId !== undefined
        ? { assigneeId: input.assigneeId }
        : {}),
    });
    if (input.contactIds !== undefined) {
      await writeTaskContacts(tx, created.id, input.contactIds);
    }
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(created.id, input.title, "created", audit),
      );
    }
    return created.id;
  });
  const row = await readTask(workspaceId, createdId);
  if (!row) throw new Error("The task row is gone.");
  const [contactsByTask, assigneeNames] = await Promise.all([
    readTaskContacts(workspaceId, [createdId]),
    readAssigneeNames(workspaceId, [row.assigneeId]),
  ]);
  return toTaskRecord(
    row,
    contactsByTask.get(createdId) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
  );
}

/**
 * Saves the scalar fields and, when `contactIds` is given, replaces the
 * task's complete contact set. Same workspace validations as creation.
 */
export async function updateTask(
  workspaceId: string,
  id: string,
  input: CrmTaskUpdate,
  audit?: { actorId: string },
): Promise<CrmTaskRecord | null> {
  const db = getDb();
  const changed = changedInputKeys(input);
  const updated = await db.transaction(async (tx) => {
    await assertRelated(tx, workspaceId, {
      assigneeId: input.assigneeId,
      contactIds: input.contactIds,
    });
    const row = await tx.orm.public.CrmTask.select("id", "title")
      .where({ id, workspaceId })
      .update({
        ...(input.title !== undefined
          ? { title: asVarchar<200>(input.title) }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
        ...(input.assigneeId !== undefined
          ? { assigneeId: input.assigneeId }
          : {}),
      });
    if (!row) return false;
    if (input.contactIds !== undefined) {
      await tx.orm.public.CrmTaskContact.select("taskId")
        .where({ taskId: id })
        .delete();
      await writeTaskContacts(tx, id, input.contactIds);
    }
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, row.title, "edited", audit, auditEditedSummary(changed)),
      );
    }
    return true;
  });
  if (!updated) return null;
  const row = await readTask(workspaceId, id);
  if (!row) throw new Error("The task row is gone.");
  const [contactsByTask, assigneeNames] = await Promise.all([
    readTaskContacts(workspaceId, [id]),
    readAssigneeNames(workspaceId, [row.assigneeId]),
  ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
  );
}

/** Completes or reopens a task: `doneAt` is stamped or cleared. */
export async function setTaskDone(
  workspaceId: string,
  id: string,
  done: boolean,
  audit?: { actorId: string },
): Promise<CrmTaskRecord | null> {
  const updated = await getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmTask.select("id", "title")
      .where({ id, workspaceId })
      .update({ doneAt: done ? Temporal.Now.instant() : null });
    if (!row) return null;
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, row.title, "edited", audit, "doneAt"),
      );
    }
    return row;
  });
  if (!updated) return null;
  const row = await readTask(workspaceId, id);
  if (!row) throw new Error("The task row is gone.");
  const [contactsByTask, assigneeNames] = await Promise.all([
    readTaskContacts(workspaceId, [id]),
    readAssigneeNames(workspaceId, [row.assigneeId]),
  ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
  );
}

/** Deletes the task; its contact join rows cascade away. `null` when absent. */
export async function deleteTask(
  workspaceId: string,
  id: string,
  audit?: { actorId: string },
): Promise<CrmTaskRecord | null> {
  const row = await readTask(workspaceId, id);
  if (!row) return null;
  const deleted = await getDb().transaction(async (tx) => {
    const label = await tx.orm.public.CrmTask.select("title")
      .where({ id, workspaceId })
      .first();
    const deleted = await tx.orm.public.CrmTask.select("id")
      .where({ id, workspaceId })
      .delete();
    if (!deleted) return null;
    if (label && audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, label.title, "deleted", audit),
      );
    }
    return deleted;
  });
  if (!deleted) return null;
  const [contactsByTask, assigneeNames] = await Promise.all([
    readTaskContacts(workspaceId, [id]),
    readAssigneeNames(workspaceId, [row.assigneeId]),
  ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
  );
}

async function readTask(
  workspaceId: string,
  id: string,
): Promise<TaskRow | null> {
  return getDb()
    .orm.public.CrmTask.select(...taskFields)
    .where({ id, workspaceId })
    .first();
}

/**
 * Contact labels for many tasks in one pass. The join rows only point at
 * same-workspace contacts (both foreign keys are workspace-scoped through
 * their parent rows), so this read is a join, not a tenant check.
 */
async function readTaskContacts(
  workspaceId: string,
  taskIds: readonly string[],
): Promise<Map<string, { id: string; name: string }[]>> {
  const byTask = new Map<string, { id: string; name: string }[]>();
  if (taskIds.length === 0) return byTask;
  const joins = await getDb()
    .orm.public.CrmTaskContact.select("taskId", "contactId")
    .where((tc) => tc.taskId.in([...taskIds]))
    .all();
  if (joins.length === 0) return byTask;
  const contactIds = [...new Set(joins.map((join) => join.contactId))];
  const contacts = await getDb()
    .orm.public.CrmContact.select("id", "name")
    .where((c) => and(c.workspaceId.eq(workspaceId), c.id.in(contactIds)))
    .all();
  const names = new Map(contacts.map((contact) => [contact.id, contact.name]));
  for (const join of joins) {
    const name = names.get(join.contactId);
    if (!name) continue;
    const list = byTask.get(join.taskId) ?? [];
    list.push({ id: join.contactId, name });
    byTask.set(join.taskId, list);
  }
  return byTask;
}

/** Writes the task's contact join rows from an already-validated id set. */
async function writeTaskContacts(
  tx: Tx,
  taskId: string,
  contactIds: readonly string[],
): Promise<void> {
  for (const contactId of new Set(contactIds)) {
    await tx.orm.public.CrmTaskContact.select("taskId").create({
      taskId,
      contactId,
    });
  }
}

/**
 * Assignee member names for many tasks in one pass. The stored assignee ids
 * only reference same-workspace members (writes validate them), so this read
 * is a join, not a tenant check.
 */
async function readAssigneeNames(
  workspaceId: string,
  assigneeIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(assigneeIds.flatMap((id) => (id ? [id] : [])))];
  if (ids.length === 0) return new Map();
  const members = await getDb()
    .orm.public.Member.select("id", "name")
    .where((m) => and(m.workspaceId.eq(workspaceId), m.id.in(ids)))
    .all();
  return new Map(members.map((member) => [member.id, member.name]));
}

type TaskRelatedChecks = {
  assigneeId?: string | null;
  contactIds?: readonly string[];
};

/**
 * The related-row checks for a task write, inside the write's own
 * transaction: a foreign key alone only checks existence, so a row from
 * another workspace would satisfy it.
 */
async function assertRelated(
  tx: Tx,
  workspaceId: string,
  checks: TaskRelatedChecks,
): Promise<void> {
  // A present null clears the relation; only a real id has to belong here.
  if (checks.assigneeId) {
    const member = await tx.orm.public.Member.select("id")
      .where({ id: checks.assigneeId, workspaceId })
      .first();
    if (!member) throw new MemberNotFoundError();
  }
  if (checks.contactIds !== undefined) {
    const ids = [...new Set(checks.contactIds)];
    if (ids.length > 0) {
      const owned = await tx.orm.public.CrmContact.select("id")
        .where((c) => and(c.workspaceId.eq(workspaceId), c.id.in(ids)))
        .all();
      if (owned.length !== ids.length) throw new TaskContactNotFoundError();
    }
  }
}
