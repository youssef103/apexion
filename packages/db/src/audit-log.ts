import { getDb, type Tx } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

export type AuditLogModuleValue = "custom_values" | "settings";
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

/** Append-only: the app exposes no route that updates or deletes an event. */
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
