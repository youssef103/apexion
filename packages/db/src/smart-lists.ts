import { getDb, type Tx } from "./client";
import { SmartListNotFoundError, isUniqueViolation } from "./errors";
import { asVarchar } from "./varchar";

/**
 * The filter AST as stored. The shared Zod schema validates it at the
 * boundary; top-level groups are AND, and within a group the conditions are
 * OR.
 */
export type SmartListFilters = {
  groups: {
    op: "and";
    conditions: {
      field: string;
      operator: "is" | "is_not" | "is_empty" | "is_not_empty" | "is_any_of";
      values: string[];
    }[];
  }[];
};

export type SmartListSort = { field: string; direction: "asc" | "desc" } | null;

export type CrmSmartListRecord = {
  id: string;
  workspaceId: string;
  name: string;
  filters: SmartListFilters;
  sort: SmartListSort;
  /** Ordered column ids: core ids and `custom:{fieldId}`. */
  columns: string[];
  position: number;
  createdAt: string;
  updatedAt: string;
};

const listFields = [
  "id",
  "workspaceId",
  "name",
  "filters",
  "sort",
  "columns",
  "position",
  "createdAt",
  "updatedAt",
] as const;

type ListRow = {
  id: string;
  workspaceId: string;
  name: string;
  filters: unknown;
  sort: unknown;
  columns: unknown;
  position: number;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toListRecord(row: ListRow): CrmSmartListRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    filters: row.filters as SmartListFilters,
    sort: (row.sort ?? null) as SmartListSort,
    columns: (row.columns ?? []) as string[],
    position: row.position,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** The workspace's smart lists in rail order. */
export async function listSmartLists(
  workspaceId: string,
): Promise<CrmSmartListRecord[]> {
  const rows = await getDb()
    .orm.public.CrmSmartList.select(...listFields)
    .where({ workspaceId })
    .orderBy((l) => l.position.asc())
    .all();
  return rows.map(toListRecord);
}

/**
 * Appends a smart list at the end of the rail. A concurrent append converges
 * on the (workspace_id, position) unique key by retrying with the new max.
 */
export async function createSmartList(
  workspaceId: string,
  input: {
    name: string;
    filters: SmartListFilters;
    sort?: SmartListSort;
    columns: string[];
  },
): Promise<CrmSmartListRecord> {
  for (;;) {
    const max = await maxPosition(workspaceId);
    try {
      const row = await getDb()
        .orm.public.CrmSmartList.select(...listFields)
        .create({
          workspaceId,
          name: asVarchar<80>(input.name),
          filters: input.filters,
          ...(input.sort !== undefined ? { sort: input.sort } : {}),
          columns: input.columns,
          position: max + 1,
        });
      return toListRecord(row);
    } catch (error) {
      if (
        !isUniqueViolation(error, {
          prefix: "crm_smart_lists_workspace_id_position_key",
        })
      ) {
        throw error;
      }
    }
  }
}

/** Renames a smart list. `null` when absent. */
export async function renameSmartList(
  workspaceId: string,
  id: string,
  name: string,
): Promise<CrmSmartListRecord | null> {
  const row = await getDb()
    .orm.public.CrmSmartList.select(...listFields)
    .where({ id, workspaceId })
    .update({ name: asVarchar<80>(name) });
  return row ? toListRecord(row) : null;
}

/**
 * Copies a smart list: the same filters, sort, and columns under a
 * "name copy" title (truncated to the name limit), appended at the rail's
 * end. `null` when absent.
 */
export async function duplicateSmartList(
  workspaceId: string,
  id: string,
): Promise<CrmSmartListRecord | null> {
  return getDb().transaction(async (tx) => {
    const source = await tx.orm.public.CrmSmartList.select(...listFields)
      .where({ id, workspaceId })
      .first();
    if (!source) return null;
    const position = await nextPosition(tx, workspaceId);
    const created = await tx.orm.public.CrmSmartList.select(
      ...listFields,
    ).create({
      workspaceId,
      name: asVarchar<80>(`${source.name} copy`.slice(0, 80)),
      filters: source.filters,
      sort: source.sort,
      columns: source.columns,
      position,
    });
    return toListRecord(created);
  });
}

/**
 * Rewrites the rail order from the complete ordered id list: every list must
 * be present and belong to the workspace, otherwise
 * `SmartListNotFoundError`.
 */
export async function reorderSmartLists(
  workspaceId: string,
  ids: readonly string[],
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const existing = await tx.orm.public.CrmSmartList.select("id")
      .where({ workspaceId })
      .all();
    const existingIds = new Set(existing.map((list) => list.id));
    const wanted = new Set(ids);
    for (const id of ids) {
      if (!existingIds.has(id)) throw new SmartListNotFoundError();
    }
    for (const id of existingIds) {
      if (!wanted.has(id)) throw new SmartListNotFoundError();
    }
    // Two passes so the (workspace_id, position) unique key never sees two
    // rows claiming one position mid-write, the way the stage rewrite does it.
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmSmartList.select("id")
        .where({ id, workspaceId })
        .update({ position: -(index + 1) });
    }
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmSmartList.select("id")
        .where({ id, workspaceId })
        .update({ position: index });
    }
  });
}

/** Deletes the smart list. `null` when absent. */
export async function deleteSmartList(
  workspaceId: string,
  id: string,
): Promise<CrmSmartListRecord | null> {
  const row = await getDb()
    .orm.public.CrmSmartList.select(...listFields)
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  await getDb()
    .orm.public.CrmSmartList.select("id")
    .where({ id, workspaceId })
    .delete();
  return toListRecord(row);
}

/** Saves the name, filters, sort, and/or columns. `null` when absent. */
export async function updateSmartList(
  workspaceId: string,
  id: string,
  input: {
    name?: string;
    filters?: SmartListFilters;
    sort?: SmartListSort;
    columns?: string[];
  },
): Promise<CrmSmartListRecord | null> {
  const row = await getDb()
    .orm.public.CrmSmartList.select(...listFields)
    .where({ id, workspaceId })
    .update({
      ...(input.name !== undefined ? { name: asVarchar<80>(input.name) } : {}),
      ...(input.filters !== undefined ? { filters: input.filters } : {}),
      ...(input.sort !== undefined ? { sort: input.sort } : {}),
      ...(input.columns !== undefined ? { columns: input.columns } : {}),
    });
  return row ? toListRecord(row) : null;
}

async function maxPosition(workspaceId: string): Promise<number> {
  const rows = await getDb()
    .orm.public.CrmSmartList.select("position")
    .where({ workspaceId })
    .all();
  return rows.reduce((max, row) => Math.max(max, row.position), -1);
}

async function nextPosition(tx: Tx, workspaceId: string): Promise<number> {
  const rows = await tx.orm.public.CrmSmartList.select("position")
    .where({ workspaceId })
    .all();
  return rows.reduce((max, row) => Math.max(max, row.position), -1) + 1;
}
