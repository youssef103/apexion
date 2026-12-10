import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import { auditLogSettingsSchema, listAuditLogEventsResultSchema } from "../schemas/audit-log";

/**
 * Workspace audit events: append-only, with no route that writes or deletes
 * one. Old events leave only through the retention set here.
 */
export const auditLogsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/settings/audit-logs",
        summary: "List the workspace's audit events across every feature, newest first",
        tags: ["Audit logs"],
      }),
    )
    .output(listAuditLogEventsResultSchema),
  getSettings: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/settings/audit-logs/settings",
        summary: "Get how many days audit events are kept",
        tags: ["Audit logs"],
      }),
    )
    .output(auditLogSettingsSchema),
  updateSettings: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/settings/audit-logs/settings",
        summary: "Set how many days audit events are kept (7, 14, 30, 60, 90, 180 or 365); older events are deleted within the hour",
        tags: ["Audit logs"],
      }),
    )
    .input(auditLogSettingsSchema)
    .output(auditLogSettingsSchema),
};
