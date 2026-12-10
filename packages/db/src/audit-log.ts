import { getDb, type Tx } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

/** One of `AUDIT_LOG_MODULES` in @systemcraft/shared; the app validates it. */
export type AuditLogModuleValue = string;
export type AuditLogActionValue = "created" | "updated" | "deleted";

/** Actor identity comes from the owner session, never from client input. */
export type AuditActor = { id: string; name: string };

export type AuditLogEventRecord = {
  id: string;
  workspaceId: string;
  name: string;
  module: AuditLogModuleValue;
  action: AuditLogActionValue;
  actorId: string | null;
  actorName: string | null;
  details: string | null;
  createdAt: { toString(): string };
};

export type AuditLogEventInput = {
  name: string;
  module: AuditLogModuleValue;
  action: AuditLogActionValue;
  actor?: AuditActor | null;
  details?: string | null;
};

const auditFields = [
  "id",
  "workspaceId",
  "name",
  "module",
  "action",
  "actorId",
  "actorName",
  "details",
  "createdAt",
] as const;

function bounded(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

/** Convenience for settings handlers that do not already own a transaction. */
export async function recordSettingsAudit(
  workspaceId: string,
  input: AuditLogEventInput,
): Promise<void> {
  await getDb().transaction((tx) =>
    recordAuditLogEvent(tx, workspaceId, input),
  );
}

/** Append-only: no route updates or deletes an event; only the retention purge removes old ones. */
export async function recordAuditLogEvent(
  tx: Tx,
  workspaceId: string,
  input: AuditLogEventInput,
): Promise<void> {
  await tx.orm.public.AuditLogEvent.select("id").create({
    workspaceId,
    name: asVarchar<200>(bounded(input.name, 200)),
    module: input.module,
    action: input.action,
    actorId: input.actor?.id ?? null,
    actorName: asVarcharOrNull<200>(
      input.actor ? bounded(input.actor.name, 200) : null,
    ),
    ...(input.details !== undefined
      ? {
          details: input.details === null ? null : bounded(input.details, 1000),
        }
      : {}),
  });
}

/** The workspace's audit trail, newest first, capped in v1. */
export async function listAuditLogEvents(
  workspaceId: string,
  limit: number,
): Promise<AuditLogEventRecord[]> {
  return getDb()
    .orm.public.AuditLogEvent.select(...auditFields)
    .where({ workspaceId })
    .orderBy((event) => event.createdAt.desc())
    .limit(limit)
    .all();
}

// ---------------------------------------------------------------------------
// Retention

/** How many days the workspace keeps audit events (feature and CRM alike). */
export async function getAuditLogRetentionDays(workspaceId: string): Promise<number> {
  const row = await getDb()
    .orm.public.Workspace.select("auditLogRetentionDays")
    .where({ id: workspaceId })
    .first();
  return row?.auditLogRetentionDays ?? 30;
}

export async function setAuditLogRetentionDays(
  workspaceId: string,
  days: number,
): Promise<number> {
  await getDb()
    .orm.public.Workspace.select("id")
    .where({ id: workspaceId })
    .update({ auditLogRetentionDays: days });
  return getAuditLogRetentionDays(workspaceId);
}

const PURGE_BATCH = 5000;
const PURGE_MAX_BATCHES = 20;

/**
 * Deletes audit events older than each workspace's retention, in bounded
 * batches so one run never holds a long lock. The only path that removes
 * events; what's left is still append-only.
 */
export async function purgeExpiredAuditEvents(): Promise<{
  featureEvents: number;
  crmEvents: number;
}> {
  const db = getDb();
  const feature = db.raw.sql`
    WITH doomed AS (
      SELECT e.id FROM audit_log_events e
      JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.created_at < now() - make_interval(days => w.audit_log_retention_days)
      LIMIT ${PURGE_BATCH}
    )
    DELETE FROM audit_log_events WHERE id IN (SELECT id FROM doomed)
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const crm = db.raw.sql`
    WITH doomed AS (
      SELECT e.id FROM crm_audit_events e
      JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.created_at < now() - make_interval(days => w.audit_log_retention_days)
      LIMIT ${PURGE_BATCH}
    )
    DELETE FROM crm_audit_events WHERE id IN (SELECT id FROM doomed)
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const drain = async (plan: typeof feature): Promise<number> => {
    let total = 0;
    for (let batch = 0; batch < PURGE_MAX_BATCHES; batch += 1) {
      const deleted = (await db.runtime().query(plan)).length;
      total += deleted;
      if (deleted < PURGE_BATCH) break;
    }
    return total;
  };
  return { featureEvents: await drain(feature), crmEvents: await drain(crm) };
}
