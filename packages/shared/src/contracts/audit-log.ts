import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import { listAuditLogEventsResultSchema } from "../schemas/audit-log";

/** Append-only workspace audit events. There is deliberately no write route. */
export const auditLogsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/settings/audit-logs",
        summary: "List the workspace's audit events, newest first",
        tags: ["Audit logs"],
      }),
    )
    .output(listAuditLogEventsResultSchema),
};
