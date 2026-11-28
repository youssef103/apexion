import { getDb } from "./client";

// ---------------------------------------------------------------------------
// Admin audit trail

export type AdminAuditEventRecord = {
  id: string;
  actorUserId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
};

export type AdminAuditEventInput = {
  actorUserId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
};

const auditFields = [
  "id",
  "actorUserId",
  "actorLabel",
  "action",
  "targetType",
  "targetId",
  "summary",
  "createdAt",
] as const;

type Timestamp = { toString(): string };

type AuditRow = {
  id: string;
  actorUserId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: Timestamp;
};

function toRecord(row: AuditRow): AdminAuditEventRecord {
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorLabel: row.actorLabel,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    summary: row.summary,
    createdAt: row.createdAt.toString(),
  };
}

/** Append-only: the app exposes no route that edits or deletes an event. */
export async function recordAdminAudit(
  input: AdminAuditEventInput,
): Promise<AdminAuditEventRecord> {
  const row = await getDb()
    .orm.public.AdminAuditEvent.select(...auditFields)
    .create(input);
  return toRecord(row as AuditRow);
}

/** Newest first. */
export async function listAdminAudit(
  limit: number,
  offset: number,
): Promise<AdminAuditEventRecord[]> {
  const rows = await getDb()
    .orm.public.AdminAuditEvent.select(...auditFields)
    .orderBy((event) => event.createdAt.desc())
    .limit(limit)
    .offset(offset)
    .all();
  return rows.map((row) => toRecord(row as AuditRow));
}
