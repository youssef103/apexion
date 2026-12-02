import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import {
  isUniqueViolation,
  LastTaskBoardError,
  LastTaskColumnError,
  MemberNotFoundError,
  TagNotFoundError,
  TaskBoardNotFoundError,
  TaskContactNotFoundError,
} from "./errors";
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

/** Urgency for ordering; none sorts after every ranked priority. */
export type CrmTaskPriorityValue =
  "none" | "low" | "medium" | "high" | "urgent";

/** Highest first; the ordering rank within a column. */
const TASK_PRIORITY_RANK: Record<CrmTaskPriorityValue, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export type CrmTaskColumnValue = {
  id: string;
  name: string;
  position: number;
  /** Entering a terminal column completes the task (stamps doneAt). */
  terminal: boolean;
};

export type CrmTaskBoardValue = {
  id: string;
  name: string;
  position: number;
  columns: CrmTaskColumnValue[];
};

export type CrmTaskRecord = {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  /** Null while the task is open; a timestamp once completed. */
  doneAt: string | null;
  status: CrmTaskStatusValue;
  boardId: string | null;
  columnId: string | null;
  /** Snapshot of the column's name at read time. */
  columnName: string | null;
  priority: CrmTaskPriorityValue;
  assigneeId: string | null;
  /** Snapshot of the assignee member's name at read time. */
  assigneeName: string | null;
  /** The contacts the task covers. */
  contacts: { id: string; name: string }[];
  /** The workspace tags the task carries. */
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type CrmTaskSave = {
  title: string;
  description?: string | null;
  dueAt?: Instant | null;
  assigneeId?: string | null;
  contactIds?: readonly string[];
  /** Omitted on create means the default board's first column. */
  columnId?: string;
  priority?: CrmTaskPriorityValue;
  tagIds?: readonly string[];
};

export type CrmTaskUpdate = {
  title?: string;
  description?: string | null;
  dueAt?: Instant | null;
  assigneeId?: string | null;
  contactIds?: readonly string[];
  columnId?: string;
  priority?: CrmTaskPriorityValue;
  tagIds?: readonly string[];
};

/** The default board and its columns, seeded on first read. */
const DEFAULT_TASK_BOARD_NAME = "Tasks";
const DEFAULT_TASK_COLUMNS = [
  { name: "To do", terminal: false },
  { name: "In progress", terminal: false },
  { name: "Done", terminal: true },
] as const;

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
  "boardId",
  "columnId",
  "priority",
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
  boardId: string | null;
  columnId: string | null;
  priority: CrmTaskPriorityValue;
  assigneeId: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

type ColumnMeta = Pick<CrmTaskColumnValue, "name" | "terminal">;

function toTaskRecord(
  row: TaskRow,
  contacts: { id: string; name: string }[],
  assigneeName: string | null,
  tagIds: readonly string[],
  column: ColumnMeta | null,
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
    boardId: row.boardId,
    columnId: row.columnId,
    columnName: column?.name ?? null,
    priority: row.priority,
    assigneeId: row.assigneeId,
    assigneeName,
    contacts,
    tagIds: [...tagIds],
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
 * Workspaces created before task boards existed have tasks with no column.
 * The first task read creates the default "Tasks" board with To do /
 * In progress / Done columns and folds those rows in by `doneAt`. A racing
 * creator converges on the board position key inside the same transaction.
 */
export async function ensureDefaultTaskBoard(
  workspaceId: string,
  tx?: Tx,
): Promise<void> {
  const run = async (handle: Tx): Promise<void> => {
    const existing = await handle.orm.public.CrmTaskBoard.select("id")
      .where({ workspaceId })
      .first();
    if (!existing) {
      try {
        const board = await handle.orm.public.CrmTaskBoard.select("id").create({
          workspaceId,
          name: asVarchar<120>(DEFAULT_TASK_BOARD_NAME),
          position: 0,
        });
        for (const [index, column] of DEFAULT_TASK_COLUMNS.entries()) {
          await handle.orm.public.CrmTaskColumn.select("id").create({
            boardId: board.id,
            name: asVarchar<60>(column.name),
            position: index,
            terminal: column.terminal,
          });
        }
      } catch (error) {
        // A concurrent creator won the position key; its board is adopted.
        if (
          !isUniqueViolation(error, "crm_task_boards_workspace_id_position_key")
        ) {
          throw error;
        }
      }
    }
    await adoptUnplacedTasks(handle, workspaceId);
  };
  await (tx ? run(tx) : getDb().transaction((handle) => run(handle)));
}

/** Places tasks that have no column yet: done ones in the terminal column. */
async function adoptUnplacedTasks(handle: Tx, workspaceId: string) {
  const board = await handle.orm.public.CrmTaskBoard.select("id")
    .where({ workspaceId })
    .orderBy((b) => b.position.asc())
    .first();
  if (!board) return;
  const unplaced = await handle.orm.public.CrmTask.select("id", "doneAt")
    .where((t) => and(t.workspaceId.eq(workspaceId), t.columnId.isNull()))
    .all();
  if (unplaced.length === 0) return;
  const columns = await handle.orm.public.CrmTaskColumn.select("id", "terminal")
    .where({ boardId: board.id })
    .orderBy((c) => c.position.asc())
    .all();
  const firstColumn = columns[0];
  const doneColumn = columns.find((column) => column.terminal) ?? null;
  if (!firstColumn) return;
  for (const task of unplaced) {
    const target = task.doneAt ? doneColumn : firstColumn;
    if (!target) continue;
    await handle.orm.public.CrmTask.select("id")
      .where({ id: task.id, workspaceId })
      .update({ boardId: board.id, columnId: target.id });
  }
}

export async function listTaskBoards(
  workspaceId: string,
): Promise<CrmTaskBoardValue[]> {
  await ensureDefaultTaskBoard(workspaceId);
  const rows = await getDb()
    .orm.public.CrmTaskBoard.select("id", "name", "position")
    .include("columns", (columns) =>
      columns
        .select("id", "name", "position", "terminal")
        .orderBy((column) => column.position.asc()),
    )
    .where({ workspaceId })
    .orderBy((board) => board.position.asc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    position: row.position,
    columns: row.columns.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      terminal: column.terminal,
    })),
  }));
}

async function readTaskBoard(
  workspaceId: string,
  id: string,
): Promise<CrmTaskBoardValue | null> {
  const row = await getDb()
    .orm.public.CrmTaskBoard.select("id", "name", "position")
    .include("columns", (columns) =>
      columns
        .select("id", "name", "position", "terminal")
        .orderBy((column) => column.position.asc()),
    )
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    columns: row.columns.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      terminal: column.terminal,
    })),
  };
}

/**
 * Creates a board with the default To do / In progress / Done columns.
 * Positions are append-only; the unique (workspace, position) key keeps
 * concurrent creators from colliding — the loser surfaces as an error.
 */
export async function createTaskBoard(
  workspaceId: string,
  input: { name: string },
): Promise<CrmTaskBoardValue> {
  const id = await getDb().transaction(async (tx) => {
    await ensureDefaultTaskBoard(workspaceId, tx);
    const existing = await tx.orm.public.CrmTaskBoard.select("position")
      .where({ workspaceId })
      .all();
    const position =
      existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;
    const board = await tx.orm.public.CrmTaskBoard.select("id").create({
      workspaceId,
      name: asVarchar<120>(input.name),
      position,
    });
    for (const [index, column] of DEFAULT_TASK_COLUMNS.entries()) {
      await tx.orm.public.CrmTaskColumn.select("id").create({
        boardId: board.id,
        name: asVarchar<60>(column.name),
        position: index,
        terminal: column.terminal,
      });
    }
    return board.id;
  });
  const record = await readTaskBoard(workspaceId, id);
  if (!record) throw new Error("The task board row is gone.");
  return record;
}

export async function renameTaskBoard(
  workspaceId: string,
  id: string,
  name: string,
): Promise<CrmTaskBoardValue | null> {
  const updated = await getDb()
    .orm.public.CrmTaskBoard.select("id")
    .where({ id, workspaceId })
    .update({ name: asVarchar<120>(name) });
  if (!updated) return null;
  return readTaskBoard(workspaceId, id);
}

/** Deletes a board; its tasks move to the first remaining board's columns. */
export async function deleteTaskBoard(
  workspaceId: string,
  id: string,
): Promise<{ success: true }> {
  await getDb().transaction(async (tx) => {
    const boards = await tx.orm.public.CrmTaskBoard.select("id")
      .where({ workspaceId })
      .orderBy((board) => board.position.asc())
      .all();
    if (!boards.some((board) => board.id === id)) {
      throw new TaskBoardNotFoundError();
    }
    if (boards.length <= 1) throw new LastTaskBoardError();
    const survivor = boards.find((board) => board.id !== id);
    if (!survivor) throw new LastTaskBoardError();
    const survivorColumns = await tx.orm.public.CrmTaskColumn.select(
      "id",
      "terminal",
    )
      .where({ boardId: survivor.id })
      .orderBy((column) => column.position.asc())
      .all();
    const firstColumn = survivorColumns[0];
    const doneColumn =
      survivorColumns.find((column) => column.terminal) ?? null;
    if (!firstColumn) throw new LastTaskColumnError();
    const moved = await tx.orm.public.CrmTask.select("id", "doneAt")
      .where({ workspaceId, boardId: id })
      .all();
    for (const task of moved) {
      const target = task.doneAt && doneColumn ? doneColumn : firstColumn;
      await tx.orm.public.CrmTask.select("id")
        .where({ id: task.id, workspaceId })
        .update({ boardId: survivor.id, columnId: target.id });
    }
    await tx.orm.public.CrmTaskBoard.select("id")
      .where({ id, workspaceId })
      .delete();
  });
  return { success: true as const };
}

/** Adds a column to the board, keeping the terminal column last. */
export async function createTaskColumn(
  workspaceId: string,
  input: { boardId: string; name: string },
): Promise<CrmTaskColumnValue | null> {
  return getDb().transaction(async (tx) => {
    const board = await tx.orm.public.CrmTaskBoard.select("id")
      .where({ id: input.boardId, workspaceId })
      .first();
    if (!board) return null;
    const ordered = await tx.orm.public.CrmTaskColumn.select(
      "id",
      "position",
      "terminal",
    )
      .where({ boardId: board.id })
      .orderBy((c) => c.position.asc())
      .all();
    const terminalAt = ordered.findIndex((entry) => entry.terminal);
    const position =
      terminalAt === -1 ? ordered.length : (ordered[terminalAt]?.position ?? 0);
    // Make room by shifting the columns at or after the slot, highest first,
    // so the unique (board, position) key is never violated mid-write.
    if (terminalAt !== -1) {
      for (const entry of [...ordered].reverse()) {
        if (entry.position < position) break;
        await tx.orm.public.CrmTaskColumn.select("id")
          .where({ id: entry.id })
          .update({ position: entry.position + 1 });
      }
    }
    const created = await tx.orm.public.CrmTaskColumn.select(
      "id",
      "name",
      "position",
      "terminal",
    ).create({
      boardId: board.id,
      name: asVarchar<60>(input.name),
      position,
      terminal: false,
    });
    return {
      id: created.id,
      name: created.name,
      position: created.position,
      terminal: created.terminal,
    };
  });
}

export async function renameTaskColumn(
  workspaceId: string,
  id: string,
  name: string,
): Promise<boolean> {
  const db = getDb();
  const column = await db.orm.public.CrmTaskColumn.select("id", "boardId")
    .where({ id })
    .first();
  if (!column) return false;
  // The join only proves the column exists; the board carries the tenant.
  const board = await db.orm.public.CrmTaskBoard.select("id")
    .where({ id: column.boardId, workspaceId })
    .first();
  if (!board) return false;
  await db.orm.public.CrmTaskColumn.select("id")
    .where({ id: column.id })
    .update({ name: asVarchar<60>(name) });
  return true;
}

/** Rewrites a board's column order from the complete ordered id list. */
export async function reorderTaskColumns(
  workspaceId: string,
  boardId: string,
  ids: readonly string[],
): Promise<CrmTaskBoardValue | null> {
  const found = await getDb().transaction(async (tx) => {
    const board = await tx.orm.public.CrmTaskBoard.select("id")
      .where({ id: boardId, workspaceId })
      .first();
    if (!board) return null;
    const existing = await tx.orm.public.CrmTaskColumn.select("id")
      .where({ boardId })
      .all();
    const existingIds = new Set(existing.map((column) => column.id));
    const wanted = new Set(ids);
    if (
      ids.length !== existing.length ||
      wanted.size !== ids.length ||
      ids.some((id) => !existingIds.has(id))
    ) {
      throw new TaskBoardNotFoundError();
    }
    // Two passes avoid the unique (board, position) key colliding mid-write.
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmTaskColumn.select("id")
        .where({ id, boardId })
        .update({ position: -(index + 1) });
    }
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmTaskColumn.select("id")
        .where({ id, boardId })
        .update({ position: index });
    }
    return true as const;
  });
  return found ? readTaskBoard(workspaceId, boardId) : null;
}

export type CrmTaskActivityValue = {
  id: string;
  taskId: string;
  contactId: string | null;
  contactName: string | null;
  kind: "internal_comment" | "customer_message";
  channel: "email" | "sms" | null;
  status: "sent" | "failed";
  body: string;
  error: string | null;
  createdAt: string;
};

function toTaskActivity(row: {
  id: string;
  taskId: string;
  contactId: string | null;
  kind: "internal_comment" | "customer_message";
  channel: "email" | "sms" | null;
  status: "sent" | "failed";
  body: string;
  error: string | null;
  createdAt: { toString(): string };
  contact?: { name: string } | null;
}): CrmTaskActivityValue {
  return {
    id: row.id,
    taskId: row.taskId,
    contactId: row.contactId,
    contactName: row.contact?.name ?? null,
    kind: row.kind,
    channel: row.channel,
    status: row.status,
    body: row.body,
    error: row.error,
    createdAt: row.createdAt.toString(),
  };
}

export async function listTaskActivities(
  workspaceId: string,
  taskId: string,
): Promise<CrmTaskActivityValue[]> {
  const rows = await getDb()
    .orm.public.CrmTaskActivity.select(
      "id",
      "taskId",
      "contactId",
      "kind",
      "channel",
      "status",
      "body",
      "error",
      "createdAt",
    )
    .include("contact", (contact) => contact.select("name"))
    .where({ workspaceId, taskId })
    .orderBy((activity) => activity.createdAt.asc())
    .all();
  return rows.map(toTaskActivity);
}

export async function createTaskComment(
  workspaceId: string,
  taskId: string,
  authorId: string,
  body: string,
): Promise<CrmTaskActivityValue | null> {
  const task = await getDb()
    .orm.public.CrmTask.select("id")
    .where({ id: taskId, workspaceId })
    .first();
  if (!task) return null;
  const row = await getDb()
    .orm.public.CrmTaskActivity.select(
      "id",
      "taskId",
      "contactId",
      "kind",
      "channel",
      "status",
      "body",
      "error",
      "createdAt",
    )
    .create({ workspaceId, taskId, authorId, kind: "internal_comment", body });
  return toTaskActivity(row);
}

export async function createTaskCustomerMessage(
  workspaceId: string,
  taskId: string,
  contactId: string,
  channel: "email" | "sms",
  body: string,
): Promise<{ activity: CrmTaskActivityValue; recipient: string } | null> {
  const task = await getDb()
    .orm.public.CrmTask.select("id")
    .where({ id: taskId, workspaceId })
    .first();
  if (!task) return null;
  const linked = await getDb()
    .orm.public.CrmTaskContact.select("contactId")
    .where({ taskId, contactId })
    .first();
  if (!linked) return null;
  const contact = await getDb()
    .orm.public.CrmContact.select("id", "name", "dnd", "dndEmail", "dndSms")
    .include("emails", (emails) =>
      emails.select("value").orderBy((email) => email.position.asc()),
    )
    .include("phones", (phones) =>
      phones.select("value").orderBy((phone) => phone.position.asc()),
    )
    .where({ id: contactId, workspaceId })
    .first();
  const recipient =
    channel === "email" ? contact?.emails[0]?.value : contact?.phones[0]?.value;
  if (
    !contact ||
    !recipient ||
    contact.dnd ||
    (channel === "email" ? contact.dndEmail : contact.dndSms)
  )
    return null;
  const row = await getDb()
    .orm.public.CrmTaskActivity.select(
      "id",
      "taskId",
      "contactId",
      "kind",
      "channel",
      "status",
      "body",
      "error",
      "createdAt",
    )
    .create({
      workspaceId,
      taskId,
      contactId,
      kind: "customer_message",
      channel,
      status: "sent",
      body,
    });
  return { activity: toTaskActivity({ ...row, contact }), recipient };
}

export async function failTaskActivity(
  workspaceId: string,
  id: string,
  error: string,
): Promise<void> {
  await getDb()
    .orm.public.CrmTaskActivity.select("id")
    .where({ id, workspaceId })
    .update({ status: "failed", error: asVarchar<500>(error.slice(0, 500)) });
}

/** Deletes a column; its tasks move to the board's first remaining column. */
export async function deleteTaskColumn(
  workspaceId: string,
  id: string,
): Promise<{ success: true }> {
  await getDb().transaction(async (tx) => {
    const column = await tx.orm.public.CrmTaskColumn.select("id", "boardId")
      .where({ id })
      .first();
    if (!column) throw new TaskBoardNotFoundError();
    const board = await tx.orm.public.CrmTaskBoard.select("id")
      .where({ id: column.boardId, workspaceId })
      .first();
    if (!board) throw new TaskBoardNotFoundError();
    const remaining = await tx.orm.public.CrmTaskColumn.select("id", "terminal")
      .where({ boardId: column.boardId })
      .orderBy((c) => c.position.asc())
      .all();
    const others = remaining.filter((entry) => entry.id !== column.id);
    if (others.length === 0) throw new LastTaskColumnError();
    const fallback = others[0];
    if (!fallback) throw new LastTaskColumnError();
    const terminal = others.find((entry) => entry.terminal) ?? null;
    const moved = await tx.orm.public.CrmTask.select("id", "doneAt")
      .where({ workspaceId, columnId: column.id })
      .all();
    for (const task of moved) {
      // Completed tasks keep their completion time and prefer a remaining
      // terminal column; open ones land on the first column, and entering a
      // terminal target stamps the timestamp so both stay in sync.
      const target = task.doneAt && terminal ? terminal : fallback;
      const doneAt =
        target.terminal && !task.doneAt ? Temporal.Now.instant() : undefined;
      await tx.orm.public.CrmTask.select("id")
        .where({ id: task.id, workspaceId })
        .update({
          columnId: target.id,
          ...(doneAt === undefined ? {} : { doneAt }),
        });
    }
    await tx.orm.public.CrmTaskColumn.select("id")
      .where({ id: column.id })
      .delete();
  });
  return { success: true as const };
}

/** Resolves a column within the workspace, or null when foreign/absent. */
async function readColumnForWorkspace(
  handle: Tx,
  workspaceId: string,
  columnId: string,
): Promise<{ id: string; boardId: string; terminal: boolean } | null> {
  const column = await handle.orm.public.CrmTaskColumn.select(
    "id",
    "boardId",
    "terminal",
  )
    .where({ id: columnId })
    .first();
  if (!column) return null;
  // The join only proves the column exists; the board carries the tenant.
  const board = await handle.orm.public.CrmTaskBoard.select("id")
    .where({ id: column.boardId, workspaceId })
    .first();
  return board ? column : null;
}

/**
 * The workspace's tasks for one view, with contact labels, tags, and column
 * names. Ordered by due date (earliest first, undated last), then priority
 * (highest first). `search` matches title or description case-insensitively.
 */
export async function listTasks(
  workspaceId: string,
  options: {
    view?: CrmTaskViewValue;
    search?: string;
    assignee?: string;
    boardId?: string;
  } = {},
): Promise<CrmTaskRecord[]> {
  const view = options.view ?? "all";
  await ensureDefaultTaskBoard(workspaceId);
  const now = Temporal.Now.instant();
  const today = now.toZonedDateTimeISO("UTC").toPlainDate();
  const rows = (
    await getDb()
      .orm.public.CrmTask.select(...taskFields)
      .where({ workspaceId })
      .orderBy((t) => t.createdAt.asc())
      .all()
  ).filter((row) => !options.boardId || row.boardId === options.boardId);
  const taskIds = rows.map((row) => row.id);
  const [contactsByTask, tagsByTask] = await Promise.all([
    readTaskContacts(workspaceId, taskIds),
    readTaskTags(taskIds),
  ]);
  const columns = await readColumns(
    rows.flatMap((row) => (row.columnId ? [row.columnId] : [])),
  );
  const search = options.search?.trim().toLowerCase();
  const withContacts = rows.map((row) => ({
    row,
    status: deriveTaskStatus(row, now, today),
    contacts: contactsByTask.get(row.id) ?? [],
    tagIds: tagsByTask.get(row.id) ?? [],
    column: row.columnId ? (columns.get(row.columnId) ?? null) : null,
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
      if (a.row.dueAt && b.row.dueAt) {
        const due = Temporal.Instant.compare(
          Temporal.Instant.from(a.row.dueAt.toString()),
          Temporal.Instant.from(b.row.dueAt.toString()),
        );
        if (due !== 0) return due;
      } else if (a.row.dueAt !== b.row.dueAt) {
        return a.row.dueAt === null ? 1 : -1;
      }
      const byPriority =
        TASK_PRIORITY_RANK[b.row.priority] - TASK_PRIORITY_RANK[a.row.priority];
      if (byPriority !== 0) return byPriority;
      return 0;
    })
    .map((task) =>
      toTaskRecord(
        task.row,
        task.contacts,
        task.row.assigneeId
          ? (assigneeNames.get(task.row.assigneeId) ?? null)
          : null,
        task.tagIds,
        task.column,
      ),
    );
}

export async function getTask(
  workspaceId: string,
  id: string,
): Promise<CrmTaskRecord | null> {
  const row = await readTask(workspaceId, id);
  if (!row) return null;
  const [contactsByTask, tagsByTask, columns, assigneeNames] =
    await Promise.all([
      readTaskContacts(workspaceId, [id]),
      readTaskTags([id]),
      readColumns(row.columnId ? [row.columnId] : []),
      readAssigneeNames(workspaceId, [row.assigneeId]),
    ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
    tagsByTask.get(id) ?? [],
    row.columnId ? (columns.get(row.columnId) ?? null) : null,
  );
}

/**
 * Creates a task. The assignee, contacts, tags, and column must belong to
 * the workspace (`MemberNotFoundError`, `TaskContactNotFoundError`,
 * `TagNotFoundError`, `TaskBoardNotFoundError`). A missing column lands the
 * task in the default board's first column.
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
      tagIds: input.tagIds,
    });
    const column = await resolveColumn(tx, workspaceId, input.columnId);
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
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      boardId: column.boardId,
      columnId: column.id,
      ...(column.terminal ? { doneAt: Temporal.Now.instant() } : {}),
    });
    if (input.contactIds !== undefined) {
      await writeTaskContacts(tx, created.id, input.contactIds);
    }
    if (input.tagIds !== undefined) {
      await writeTaskTags(tx, created.id, input.tagIds);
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
  const [contactsByTask, tagsByTask, columns, assigneeNames] =
    await Promise.all([
      readTaskContacts(workspaceId, [createdId]),
      readTaskTags([createdId]),
      readColumns(row.columnId ? [row.columnId] : []),
      readAssigneeNames(workspaceId, [row.assigneeId]),
    ]);
  return toTaskRecord(
    row,
    contactsByTask.get(createdId) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
    tagsByTask.get(createdId) ?? [],
    row.columnId ? (columns.get(row.columnId) ?? null) : null,
  );
}

/** The column to place a task in, adopting the default board when needed. */
async function resolveColumn(
  handle: Tx,
  workspaceId: string,
  columnId?: string,
): Promise<{ id: string; boardId: string; terminal: boolean }> {
  if (columnId !== undefined) {
    const column = await readColumnForWorkspace(handle, workspaceId, columnId);
    if (!column) throw new TaskBoardNotFoundError();
    return column;
  }
  await ensureDefaultTaskBoard(workspaceId, handle);
  const board = await handle.orm.public.CrmTaskBoard.select("id")
    .where({ workspaceId })
    .orderBy((b) => b.position.asc())
    .first();
  const first = board
    ? await handle.orm.public.CrmTaskColumn.select("id", "boardId", "terminal")
        .where({ boardId: board.id })
        .orderBy((c) => c.position.asc())
        .first()
    : null;
  if (!first) throw new TaskBoardNotFoundError();
  return first;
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
      tagIds: input.tagIds,
    });
    const current = await tx.orm.public.CrmTask.select("id", "title", "doneAt")
      .where({ id, workspaceId })
      .first();
    if (!current) return false;
    let placement: { id: string; boardId: string; terminal: boolean } | null =
      null;
    if (input.columnId !== undefined) {
      placement = await resolveColumn(tx, workspaceId, input.columnId);
    }
    await tx.orm.public.CrmTask.select("id")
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
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(placement
          ? {
              boardId: placement.boardId,
              columnId: placement.id,
              // The column's terminal flag and the completion timestamp
              // stay in sync, written only when the move changes them.
              doneAt:
                placement.terminal && !current.doneAt
                  ? Temporal.Now.instant()
                  : !placement.terminal && current.doneAt
                    ? null
                    : undefined,
            }
          : {}),
      });
    if (input.contactIds !== undefined) {
      await writeTaskContacts(tx, id, input.contactIds);
    }
    if (input.tagIds !== undefined) {
      await writeTaskTags(tx, id, input.tagIds);
    }
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          id,
          current.title,
          "edited",
          audit,
          auditEditedSummary(changed),
        ),
      );
    }
    return true;
  });
  if (!updated) return null;
  const row = await readTask(workspaceId, id);
  if (!row) throw new Error("The task row is gone.");
  const [contactsByTask, tagsByTask, columns, assigneeNames] =
    await Promise.all([
      readTaskContacts(workspaceId, [id]),
      readTaskTags([id]),
      readColumns(row.columnId ? [row.columnId] : []),
      readAssigneeNames(workspaceId, [row.assigneeId]),
    ]);
  return toTaskRecord(
    row,
    contactsByTask.get(id) ?? [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
    tagsByTask.get(id) ?? [],
    row.columnId ? (columns.get(row.columnId) ?? null) : null,
  );
}

/**
 * Moves a task to another board column. Entering a terminal column stamps
 * `doneAt`; leaving one clears the timestamp, so the column and the
 * completion time never disagree.
 */
export async function setTaskColumn(
  workspaceId: string,
  id: string,
  columnId: string,
  audit?: { actorId: string },
): Promise<CrmTaskRecord | null> {
  const moved = await getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmTask.select(
      "id",
      "title",
      "doneAt",
      "columnId",
    )
      .where({ id, workspaceId })
      .first();
    if (!row) return false;
    const column = await readColumnForWorkspace(tx, workspaceId, columnId);
    if (!column) throw new TaskBoardNotFoundError();
    if (row.columnId === column.id) return true;
    await tx.orm.public.CrmTask.select("id")
      .where({ id, workspaceId })
      .update({
        boardId: column.boardId,
        columnId: column.id,
        doneAt: column.terminal ? (row.doneAt ?? Temporal.Now.instant()) : null,
      });
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, row.title, "edited", audit, "columnId"),
      );
    }
    return true;
  });
  if (!moved) return null;
  return getTask(workspaceId, id);
}

/**
 * Completes or reopens a task: `doneAt` is stamped or cleared and the task
 * moves to its board's terminal column or its first column.
 */
export async function setTaskDone(
  workspaceId: string,
  id: string,
  done: boolean,
  audit?: { actorId: string },
): Promise<CrmTaskRecord | null> {
  const updated = await getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmTask.select(
      "id",
      "title",
      "doneAt",
      "boardId",
    )
      .where({ id, workspaceId })
      .first();
    if (!row) return null;
    await ensureDefaultTaskBoard(workspaceId, tx);
    let boardId = row.boardId;
    if (!boardId) {
      const board = await tx.orm.public.CrmTaskBoard.select("id")
        .where({ workspaceId })
        .orderBy((b) => b.position.asc())
        .first();
      boardId = board?.id ?? null;
    }
    let columnId: string | null = null;
    if (boardId) {
      const columns = await tx.orm.public.CrmTaskColumn.select("id", "terminal")
        .where({ boardId })
        .orderBy((c) => c.position.asc())
        .all();
      const terminal = columns.find((column) => column.terminal) ?? null;
      columnId = (done ? (terminal ?? columns[0]) : columns[0])?.id ?? null;
    }
    await tx.orm.public.CrmTask.select("id")
      .where({ id, workspaceId })
      .update({
        doneAt: done ? (row.doneAt ?? Temporal.Now.instant()) : null,
        ...(boardId ? { boardId } : {}),
        ...(columnId ? { columnId } : {}),
      });
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, row.title, "edited", audit, "doneAt"),
      );
    }
    return true;
  });
  if (!updated) return null;
  return getTask(workspaceId, id);
}

/** Deletes the task; its contact and tag join rows cascade away. */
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
  const [assigneeNames, columns] = await Promise.all([
    readAssigneeNames(workspaceId, [row.assigneeId]),
    row.columnId ? readColumns([row.columnId]) : Promise.resolve(new Map()),
  ]);
  return toTaskRecord(
    row,
    // The join rows cascaded away with the task, so only the row snapshot
    // survives; the record describes the task as it was until deletion.
    [],
    row.assigneeId ? (assigneeNames.get(row.assigneeId) ?? null) : null,
    [],
    row.columnId ? (columns.get(row.columnId) ?? null) : null,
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

/** Column name and terminal flag for many columns in one pass. */
async function readColumns(
  columnIds: readonly string[],
): Promise<Map<string, ColumnMeta>> {
  const ids = [...new Set(columnIds)];
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .orm.public.CrmTaskColumn.select("id", "name", "terminal")
    .where((column) => column.id.in(ids))
    .all();
  return new Map(
    rows.map((row) => [row.id, { name: row.name, terminal: row.terminal }]),
  );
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

/** Replaces the task's contact set: adds missing joins, drops removed ones. */
async function writeTaskContacts(
  tx: Tx,
  taskId: string,
  contactIds: readonly string[],
): Promise<void> {
  const existing = await tx.orm.public.CrmTaskContact.select("contactId")
    .where({ taskId })
    .all();
  const have = new Set(existing.map((row) => row.contactId));
  const want = new Set(contactIds);
  for (const contactId of want) {
    if (have.has(contactId)) continue;
    await tx.orm.public.CrmTaskContact.select("taskId").create({
      taskId,
      contactId,
    });
  }
  for (const row of have) {
    if (want.has(row)) continue;
    await tx.orm.public.CrmTaskContact.select("taskId")
      .where({ taskId, contactId: row })
      .delete();
  }
}

/** Tag ids the tasks carry, for many tasks in one pass. */
async function readTaskTags(
  taskIds: readonly string[],
): Promise<Map<string, string[]>> {
  const byTask = new Map<string, string[]>();
  if (taskIds.length === 0) return byTask;
  const joins = await getDb()
    .orm.public.CrmTaskTag.select("taskId", "tagId")
    .where((tc) => tc.taskId.in([...taskIds]))
    .all();
  for (const join of joins) {
    const list = byTask.get(join.taskId) ?? [];
    list.push(join.tagId);
    byTask.set(join.taskId, list);
  }
  return byTask;
}

/** Replaces the task's tag set: adds missing joins, drops removed ones. */
async function writeTaskTags(
  tx: Tx,
  taskId: string,
  tagIds: readonly string[],
): Promise<void> {
  const existing = await tx.orm.public.CrmTaskTag.select("tagId")
    .where({ taskId })
    .all();
  const have = new Set(existing.map((row) => row.tagId));
  const want = new Set(tagIds);
  for (const tagId of want) {
    if (have.has(tagId)) continue;
    await tx.orm.public.CrmTaskTag.select("taskId").create({ taskId, tagId });
  }
  for (const row of have) {
    if (want.has(row)) continue;
    await tx.orm.public.CrmTaskTag.select("taskId")
      .where({ taskId, tagId: row })
      .delete();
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
  tagIds?: readonly string[];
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
  if (checks.tagIds !== undefined) {
    const ids = [...new Set(checks.tagIds)];
    if (ids.length > 0) {
      const owned = await tx.orm.public.CrmTag.select("id")
        .where((tag) => and(tag.workspaceId.eq(workspaceId), tag.id.in(ids)))
        .all();
      if (owned.length !== ids.length) throw new TagNotFoundError();
    }
  }
}
