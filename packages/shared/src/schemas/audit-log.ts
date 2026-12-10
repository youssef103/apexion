import * as z from "zod";

/** The feature area an audit event belongs to, as the audit log filters it. */
export const AUDIT_LOG_MODULES = [
  "settings",
  "custom_values",
  "features",
  "crm",
  "inbox",
  "channels",
  "chat_widget",
  "knowledge",
  "agent",
  "phone",
  "appointments",
  "calendars",
  "calendar_widgets",
  "mailboxes",
  "email_marketing",
  "social_planner",
  "ads",
  "affiliates",
  "marketing",
  "sites",
  "workflows",
  "media",
  "reports",
  "billing",
  "integrations",
  "other",
] as const;
/** Stored as text, so an area this build doesn't know yet reads as "other". */
export const auditLogModuleSchema = z.enum(AUDIT_LOG_MODULES).catch("other");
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

/** How long audit events are kept before the hourly cleanup removes them. */
export const AUDIT_LOG_RETENTION_DAYS = [7, 14, 30, 60, 90, 180, 365] as const;
export const DEFAULT_AUDIT_LOG_RETENTION_DAYS = 30;
export const auditLogSettingsSchema = z.object({
  retentionDays: z
    .number()
    .int()
    .refine((days) => (AUDIT_LOG_RETENTION_DAYS as readonly number[]).includes(days), {
      message: "Choose one of the offered retention periods.",
    }),
});
export type AuditLogSettings = z.infer<typeof auditLogSettingsSchema>;

