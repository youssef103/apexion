import "server-only";
import {
  getAuditLogRetentionDays,
  listAuditEvents,
  listAuditLogEvents,
  setAuditLogRetentionDays,
} from "@systemcraft/db";
import { auditLogModuleSchema, type AuditLogAction, type AuditLogEvent } from "@systemcraft/shared";
import { assertLocationFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";

/** V1 has no server-side pagination; the screen filters this capped trail. */
const AUDIT_EVENT_LIMIT = 500;

const CRM_ACTIONS: Record<string, AuditLogAction> = {
  created: "created",
  deleted: "deleted",
};

/**
 * One trail for the whole workspace: feature and settings events, plus the
 * CRM's own record history, newest first.
 */
export const list = ownerProcedure.auditLogs.list.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "auditLogs");
    const [events, crmEvents] = await Promise.all([
      listAuditLogEvents(context.workspaceId, AUDIT_EVENT_LIMIT),
      listAuditEvents(context.workspaceId, {}, AUDIT_EVENT_LIMIT),
    ]);
    const merged: AuditLogEvent[] = [
      ...events.map((event) => ({
        id: event.id,
        name: event.name,
        module: auditLogModuleSchema.parse(event.module),
        action: event.action,
        actorName: event.actorName,
        details: event.details,
        createdAt: new Date(String(event.createdAt)),
      })),
      ...crmEvents.map((event) => ({
        id: event.id,
        name: event.entityLabel,
        module: "crm" as const,
        action: CRM_ACTIONS[event.action] ?? ("updated" as const),
        actorName: event.actorName,
        details: [event.entityType, event.action, event.summary].filter(Boolean).join(" · "),
        createdAt: new Date(String(event.createdAt)),
      })),
    ];
    merged.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { events: merged.slice(0, AUDIT_EVENT_LIMIT) };
  },
);

export const getSettings = ownerProcedure.auditLogs.getSettings.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "auditLogs");
    return { retentionDays: await getAuditLogRetentionDays(context.workspaceId) };
  },
);

export const updateSettings = ownerProcedure.auditLogs.updateSettings.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "auditLogs");
    return {
      retentionDays: await setAuditLogRetentionDays(context.workspaceId, input.retentionDays),
    };
  },
);
