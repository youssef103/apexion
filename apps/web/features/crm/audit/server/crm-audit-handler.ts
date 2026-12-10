import "server-only";
import * as crmDb from "@systemcraft/db";
import { assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

/** Newest first, capped: v1 has no pagination on the audit log. */
const AUDIT_EVENT_LIMIT = 200;

export const listAuditEvents = ownerProcedure.crm.listAuditEvents.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "auditLogs");
    const events = await crmDb.listAuditEvents(
      context.workspaceId,
      {},
      AUDIT_EVENT_LIMIT,
    );
    return {
      events: events.map((event) => ({
        id: event.id,
        entityType: event.entityType,
        entityId: event.entityId,
        entityLabel: event.entityLabel,
        action: event.action,
        summary: event.summary,
        actorName: event.actorName,
        createdAt: event.createdAt,
      })),
    };
  },
);
