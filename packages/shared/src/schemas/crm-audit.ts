import * as z from "zod";

// ---------------------------------------------------------------------------
// Audit events

export const CRM_AUDIT_ENTITY_TYPES = [
  "contact",
  "company",
  "opportunity",
  "task",
  "note",
] as const;
export const crmAuditEntityTypeSchema = z.enum(CRM_AUDIT_ENTITY_TYPES);
export type CrmAuditEntityType = z.infer<typeof crmAuditEntityTypeSchema>;

export const CRM_AUDIT_ACTIONS = [
  "created",
  "edited",
  "deleted",
  "merged",
  "restored",
] as const;
export const crmAuditActionSchema = z.enum(CRM_AUDIT_ACTIONS);
export type CrmAuditAction = z.infer<typeof crmAuditActionSchema>;

export const CRM_AUDIT_SUMMARY_MAX_LENGTH = 500;

export const crmAuditEventSchema = z.object({
  id: z.string().uuid(),
  entityType: crmAuditEntityTypeSchema,
  entityId: z.string().uuid(),
  /** Name/title snapshot shown even after the entity is deleted. */
  entityLabel: z.string(),
  action: crmAuditActionSchema,
  /** Short field-level change text. */
  summary: z
    .string()
    .trim()
    .max(CRM_AUDIT_SUMMARY_MAX_LENGTH, {
      error: `Keep the summary under ${CRM_AUDIT_SUMMARY_MAX_LENGTH} characters.`,
    })
    .nullish(),
  /** Snapshot of the acting member's name. */
  actorName: z.string().nullable(),
  /** Immutable: audit events are never edited, so there's no updatedAt. */
  createdAt: z.string(),
});
export type CrmAuditEvent = z.infer<typeof crmAuditEventSchema>;
