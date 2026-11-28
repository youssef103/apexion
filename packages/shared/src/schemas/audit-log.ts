import * as z from "zod";

export const AUDIT_LOG_MODULES = ["custom_values", "settings"] as const;
export const auditLogModuleSchema = z.enum(AUDIT_LOG_MODULES);
export type AuditLogModule = z.infer<typeof auditLogModuleSchema>;

export const AUDIT_LOG_ACTIONS = ["created", "updated", "deleted"] as const;
export const auditLogActionSchema = z.enum(AUDIT_LOG_ACTIONS);
export type AuditLogAction = z.infer<typeof auditLogActionSchema>;

export const auditLogEventSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  module: auditLogModuleSchema,
  action: auditLogActionSchema,
  /** Snapshot of the acting member's name at write time. */
  actorName: z.string().nullable(),
  /** Short, human-readable change description. */
  details: z.string().nullable(),
  createdAt: z.date(),
});
export type AuditLogEvent = z.infer<typeof auditLogEventSchema>;

export const listAuditLogEventsResultSchema = z.object({
  events: z.array(auditLogEventSchema),
});
export type ListAuditLogEventsResult = z.infer<
  typeof listAuditLogEventsResultSchema
>;
