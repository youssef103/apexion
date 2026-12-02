import { and } from "@prisma/orm-postgres/orm-client";
import { getDb, type Tx } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

export type CrmAuditEntityTypeValue =
  "contact" | "company" | "opportunity" | "task" | "note";

export type CrmAuditActionValue =
  "created" | "edited" | "deleted" | "merged" | "restored";

export type CrmAuditEventRecord = {
  id: string;
  workspaceId: string;
  entityType: CrmAuditEntityTypeValue;
  entityId: string;
  /** Name/title snapshot, so history stays readable after a delete. */
  entityLabel: string;
  action: CrmAuditActionValue;
  summary: string | null;
  actorId: string | null;
  /** Snapshot of the acting member's name at read time. */
  actorName: string | null;
  createdAt: string;
};

const auditFields = [
  "id",
  "workspaceId",
  "entityType",
  "entityId",
  "entityLabel",
  "action",
  "summary",
  "actorId",
  "actorName",
  "createdAt",
] as const;

type AuditRow = {
  id: string;
  workspaceId: string;
  entityType: CrmAuditEntityTypeValue;
  entityId: string;
  entityLabel: string;
  action: CrmAuditActionValue;
  summary: string | null;
  actorId: string | null;
  actorName: string | null;
  createdAt: { toString(): string };
};

function toAuditRecord(
  row: AuditRow,
  actorName: string | null,
): CrmAuditEventRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    action: row.action,
    summary: row.summary,
    actorId: row.actorId,
    actorName,
    createdAt: row.createdAt.toString(),
  };
}

/**
 * The keys of a save whose value was actually provided — the field names for
 * an edited event's summary, joined as one `name, phone`-style text.
 */
export function changedInputKeys(input: object): string[] {
  return Object.entries(input)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key);
}

/** The edited fields' names as one short summary text; null when empty. */
export function auditEditedSummary(fields: readonly string[]): string | null {
  const summary = [...new Set(fields)].join(", ");
  return summary === "" ? null : summary.slice(0, 500);
}

export type CrmAuditEventInput = {
  entityType: CrmAuditEntityTypeValue;
  entityId: string;
  entityLabel: string;
  action: CrmAuditActionValue;
  summary?: string | null;
  actorId?: string | null;
  /** Used when there is no member row to resolve a name from. */
  actorName?: string | null;
};

/**
 * Records one audit event on an existing transaction, so callers that already
 * mutate rows can persist the event atomically with their write.
 */
export async function recordAuditEvent(
  tx: Tx,
  workspaceId: string,
  input: CrmAuditEventInput,
): Promise<void> {
  await tx.orm.public.CrmAuditEvent.select("id").create({
    workspaceId,
    entityType: input.entityType,
    entityId: input.entityId,
    entityLabel: asVarchar<200>(input.entityLabel),
    action: input.action,
    ...(input.summary !== undefined
      ? { summary: asVarcharOrNull<500>(input.summary) }
      : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    ...(!input.actorId && input.actorName
      ? { actorName: asVarcharOrNull<200>(input.actorName) }
      : {}),
  });
}

/**
 * The workspace's audit trail, newest first, optionally scoped to one entity
 * or entity type.
 */
export async function listAuditEvents(
  workspaceId: string,
  scope: { entityType?: CrmAuditEntityTypeValue; entityId?: string },
  limit: number,
): Promise<CrmAuditEventRecord[]> {
  const rows = await getDb()
    .orm.public.CrmAuditEvent.select(...auditFields)
    .where((e) => {
      if (scope.entityType && scope.entityId) {
        return and(
          e.workspaceId.eq(workspaceId),
          e.entityType.eq(scope.entityType),
          e.entityId.eq(scope.entityId),
        );
      }
      if (scope.entityType) {
        return and(
          e.workspaceId.eq(workspaceId),
          e.entityType.eq(scope.entityType),
        );
      }
      if (scope.entityId) {
        return and(
          e.workspaceId.eq(workspaceId),
          e.entityId.eq(scope.entityId),
        );
      }
      return e.workspaceId.eq(workspaceId);
    })
    .orderBy((e) => e.createdAt.desc())
    .limit(limit)
    .all();
  const actorIds = [
    ...new Set(rows.flatMap((row) => (row.actorId ? [row.actorId] : []))),
  ];
  const actors = actorIds.length
    ? await getDb()
        .orm.public.Member.select("id", "name")
        .where((m) => and(m.workspaceId.eq(workspaceId), m.id.in(actorIds)))
        .all()
    : [];
  const names = new Map(actors.map((actor) => [actor.id, actor.name]));
  return rows.map((row) =>
    toAuditRecord(
      row,
      row.actorId ? (names.get(row.actorId) ?? row.actorName) : row.actorName,
    ),
  );
}
