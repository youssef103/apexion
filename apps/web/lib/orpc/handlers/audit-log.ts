import "server-only";
import { listAuditLogEvents } from "@systemcraft/db";
import { ownerProcedure } from "../procedures";

/** V1 has no server-side pagination; the screen filters this capped trail. */
const AUDIT_EVENT_LIMIT = 500;

export const list = ownerProcedure.auditLogs.list.handler(
  async ({ context }) => {
    const events = await listAuditLogEvents(
      context.workspaceId,
      AUDIT_EVENT_LIMIT,
    );
    return {
      events: events.map((event) => ({
        id: event.id,
        name: event.name,
        module: event.module,
        action: event.action,
        actorName: event.actorName,
        details: event.details,
        createdAt: new Date(String(event.createdAt)),
      })),
    };
  },
);
