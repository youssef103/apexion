import { Temporal } from "temporal-polyfill";
import { and } from "@prisma/orm-postgres/orm-client";
import { getDb } from "./client";
import { ImportRunActiveError } from "./errors";
import { asVarchar } from "./varchar";

export type CrmImportObjectValue = "contact" | "company" | "opportunity";

export type CrmImportModeValue = "create" | "create_update" | "update";

export type CrmImportStatusValue =
  "running" | "completed" | "completed_with_errors" | "failed";

/** One failed row: its spreadsheet row number and the reason. */
export type CrmImportErrorEntry = { row: number; message: string };

export type CrmImportRunRecord = {
  id: string;
  workspaceId: string;
  object: CrmImportObjectValue;
  mode: CrmImportModeValue;
  status: CrmImportStatusValue;
  fileName: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  errors: CrmImportErrorEntry[];
  startedAt: string;
  completedAt: string | null;
  createdBy: string | null;
  /** Snapshot of the starting member's name at read time. */
  createdByName: string | null;
};

const runFields = [
  "id",
  "workspaceId",
  "object",
  "mode",
  "status",
  "fileName",
  "totalRows",
  "createdCount",
  "updatedCount",
  "skippedCount",
  "failedCount",
  "errors",
  "startedAt",
  "completedAt",
  "createdBy",
] as const;

type RunRow = {
  id: string;
  workspaceId: string;
  object: CrmImportObjectValue;
  mode: CrmImportModeValue;
  status: CrmImportStatusValue;
  fileName: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  errors: unknown;
  startedAt: { toString(): string };
  completedAt: { toString(): string } | null;
  createdBy: string | null;
};

function toRunRecord(
  row: RunRow,
  createdByName: string | null,
): CrmImportRunRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    object: row.object,
    mode: row.mode,
    status: row.status,
    fileName: row.fileName,
    totalRows: row.totalRows,
    createdCount: row.createdCount,
    updatedCount: row.updatedCount,
    skippedCount: row.skippedCount,
    failedCount: row.failedCount,
    errors: toErrorEntries(row.errors),
    startedAt: row.startedAt.toString(),
    completedAt: row.completedAt ? row.completedAt.toString() : null,
    createdBy: row.createdBy,
    createdByName,
  };
}

// The errors column is a json array of { row, message }; anything else is
// treated as absent.
function toErrorEntries(value: unknown): CrmImportErrorEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: CrmImportErrorEntry[] = [];
  for (const entry of value) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      "row" in entry &&
      "message" in entry &&
      typeof (entry as { row: unknown }).row === "number" &&
      typeof (entry as { message: unknown }).message === "string"
    ) {
      entries.push({
        row: (entry as { row: number }).row,
        message: (entry as { message: string }).message,
      });
    }
  }
  return entries;
}

/**
 * Snapshot names of the starting members, in one pass. The stored ids only
 * reference same-workspace members (the workspace FK is on the run row), so
 * this read is a join, not a tenant check.
 */
async function readCreatedByNames(
  workspaceId: string,
  createdByIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(createdByIds.flatMap((id) => (id ? [id] : [])))];
  if (ids.length === 0) return new Map();
  const members = await getDb()
    .orm.public.Member.select("id", "name")
    .where((m) => and(m.workspaceId.eq(workspaceId), m.id.in(ids)))
    .all();
  return new Map(members.map((member) => [member.id, member.name]));
}

const activeRunsByWorkspace = new Map<string, Promise<unknown>>();

/**
 * Opens a new import run in the `running` state. Only one run may be active
 * per workspace: the check + create are serialized in-process (v1 is a
 * single Next.js server) and run inside one transaction. A DB-level partial
 * unique index is future work if imports ever run on multiple nodes.
 */
export async function createImportRun(
  workspaceId: string,
  input: {
    object: CrmImportObjectValue;
    mode: CrmImportModeValue;
    fileName: string;
    createdBy?: string | null;
  },
): Promise<CrmImportRunRecord> {
  const previous = activeRunsByWorkspace.get(workspaceId) ?? Promise.resolve();
  const request = previous
    .catch(() => undefined)
    .then(async () => {
      return getDb().transaction(async (tx) => {
        const active = await tx.orm.public.CrmImportRun.select("id")
          .where({ workspaceId, status: "running" })
          .first();
        if (active) throw new ImportRunActiveError();
        return tx.orm.public.CrmImportRun.select(...runFields).create({
          workspaceId,
          object: input.object,
          mode: input.mode,
          fileName: asVarchar<255>(input.fileName),
          ...(input.createdBy !== undefined
            ? { createdBy: input.createdBy }
            : {}),
        });
      });
    });
  activeRunsByWorkspace.set(workspaceId, request);
  let row;
  try {
    row = await request;
  } finally {
    if (activeRunsByWorkspace.get(workspaceId) === request) {
      activeRunsByWorkspace.delete(workspaceId);
    }
  }
  const names = await readCreatedByNames(workspaceId, [row.createdBy]);
  return toRunRecord(
    row,
    row.createdBy ? (names.get(row.createdBy) ?? null) : null,
  );
}

/**
 * Settles a run: the final status, the row counts, and optionally the capped
 * error list. `null` when the run isn't in this workspace.
 */
export async function completeImportRun(
  workspaceId: string,
  id: string,
  input: {
    status: Exclude<CrmImportStatusValue, "running">;
    counts?: {
      totalRows?: number;
      createdCount?: number;
      updatedCount?: number;
      skippedCount?: number;
      failedCount?: number;
    };
    errors?: CrmImportErrorEntry[] | null;
  },
): Promise<CrmImportRunRecord | null> {
  const row = await getDb()
    .orm.public.CrmImportRun.select(...runFields)
    .where({ id, workspaceId })
    .update({
      status: input.status,
      completedAt: Temporal.Now.instant(),
      ...(input.counts?.totalRows !== undefined
        ? { totalRows: input.counts.totalRows }
        : {}),
      ...(input.counts?.createdCount !== undefined
        ? { createdCount: input.counts.createdCount }
        : {}),
      ...(input.counts?.updatedCount !== undefined
        ? { updatedCount: input.counts.updatedCount }
        : {}),
      ...(input.counts?.skippedCount !== undefined
        ? { skippedCount: input.counts.skippedCount }
        : {}),
      ...(input.counts?.failedCount !== undefined
        ? { failedCount: input.counts.failedCount }
        : {}),
      ...(input.errors !== undefined ? { errors: input.errors } : {}),
    });
  if (!row) return null;
  const names = await readCreatedByNames(workspaceId, [row.createdBy]);
  return toRunRecord(
    row,
    row.createdBy ? (names.get(row.createdBy) ?? null) : null,
  );
}

/** The workspace's import runs, newest first. */
export async function listImportRuns(
  workspaceId: string,
  limit = 50,
): Promise<CrmImportRunRecord[]> {
  const rows = await getDb()
    .orm.public.CrmImportRun.select(...runFields)
    .where({ workspaceId })
    .orderBy((r) => r.startedAt.desc())
    .limit(limit)
    .all();
  const names = await readCreatedByNames(
    workspaceId,
    rows.map((row) => row.createdBy),
  );
  return rows.map((row) =>
    toRunRecord(row, row.createdBy ? (names.get(row.createdBy) ?? null) : null),
  );
}

export async function getImportRun(
  workspaceId: string,
  id: string,
): Promise<CrmImportRunRecord | null> {
  const row = await getDb()
    .orm.public.CrmImportRun.select(...runFields)
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  const names = await readCreatedByNames(workspaceId, [row.createdBy]);
  return toRunRecord(
    row,
    row.createdBy ? (names.get(row.createdBy) ?? null) : null,
  );
}
