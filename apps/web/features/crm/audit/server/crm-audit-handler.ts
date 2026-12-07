import "server-only";
import * as crmDb from "@systemcraft/db";
import { assertAnyFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

/** The audit log serves every CRM area, so any one of them keeps it usable. */
const ANY_CRM = ["pipeline", "contacts", "companies"] as const;

/** Newest first, capped: v1 has no pagination on the audit log. */
const AUDIT_EVENT_LIMIT = 200;

export const listAuditEvents = ownerProcedure.crm.listAuditEvents.handler(
  async ({ context }) => {
    assertAnyFeature(context.workspaceFeatures, ANY_CRM);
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
