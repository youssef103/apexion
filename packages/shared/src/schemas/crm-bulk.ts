import * as z from "zod";
import { EMAIL_SUBJECT_MAX_LENGTH } from "./contact-reply.ts";
import { MESSAGE_MAX_LENGTH } from "./conversation.ts";
import { headerSafeText, outgoingEmailFields } from "./email-compose.ts";

/** Per-request cap for every contacts bulk action that touches contacts one by one. */
export const CRM_BULK_ACTION_LIMIT = 50;

export const CRM_BULK_MESSAGE_CHANNELS = ["sms", "whatsapp", "email"] as const;
export const crmBulkMessageChannelSchema = z.enum(CRM_BULK_MESSAGE_CHANNELS);
export type CrmBulkMessageChannel = z.infer<typeof crmBulkMessageChannelSchema>;

export const crmBulkContactIdsSchema = z
  .array(z.string().uuid())
  .min(1)
  .max(CRM_BULK_ACTION_LIMIT, {
    error: `Pick up to ${CRM_BULK_ACTION_LIMIT} contacts at a time.`,
  })
  .refine((ids) => new Set(ids).size === ids.length, {
    error: "Each contact can only be picked once.",
  });

/** Why a contact was left out of a bulk action, or why it failed. */
export const CRM_BULK_REASONS = [
  "notFound",
  "dnd",
  "noAddress",
  "channelOff",
  "channelNotConnected",
  "noMailbox",
  "noOpenConversation",
  "workflowNotPublished",
  "unavailable",
] as const;
export const crmBulkReasonSchema = z.enum(CRM_BULK_REASONS);
export type CrmBulkReason = z.infer<typeof crmBulkReasonSchema>;

export const CRM_BULK_STATUSES = ["done", "skipped", "failed"] as const;
export const crmBulkItemSchema = z.object({
  contactId: z.string().uuid(),
  status: z.enum(CRM_BULK_STATUSES),
  reason: crmBulkReasonSchema.nullable(),
});
export type CrmBulkItem = z.infer<typeof crmBulkItemSchema>;

/** Per-contact outcomes; a partial failure is never reported as full success. */
export const crmBulkResultSchema = z.object({
  done: z.number().int(),
  skipped: z.number().int(),
  failed: z.number().int(),
  results: z.array(crmBulkItemSchema),
});
export type CrmBulkResult = z.infer<typeof crmBulkResultSchema>;

export const previewBulkMessageInputSchema = z.object({
  contactIds: crmBulkContactIdsSchema,
  channel: crmBulkMessageChannelSchema,
});

export const previewBulkMessageResultSchema = z.object({
  results: z.array(
    z.object({
      contactId: z.string().uuid(),
      status: z.enum(["ready", "skipped"]),
      reason: crmBulkReasonSchema.nullable(),
    }),
  ),
});
export type PreviewBulkMessageResult = z.infer<
  typeof previewBulkMessageResultSchema
>;

/** Email-only fields a bulk send may carry. Cc and Bcc are not offered: each contact gets their own thread. */
const bulkEmailFields = {
  bodyHtml: outgoingEmailFields.bodyHtml,
  fromName: outgoingEmailFields.fromName,
};

export const sendBulkMessageInputSchema = z
  .object({
    contactIds: crmBulkContactIdsSchema,
    channel: crmBulkMessageChannelSchema,
    /** Required for email, ignored for SMS and WhatsApp. */
    subject: headerSafeText(EMAIL_SUBJECT_MAX_LENGTH).optional(),
    body: z.string().trim().max(MESSAGE_MAX_LENGTH).default(""),
    ...bulkEmailFields,
  })
  .refine(
    (input) =>
      input.channel !== "email" ||
      (input.subject !== undefined && input.subject !== ""),
    { error: "Give the email a subject.", path: ["subject"] },
  )
  .refine(
    (input) =>
      input.body !== "" ||
      (input.channel === "email" && (input.bodyHtml ?? "").trim() !== ""),
    { error: "Write a message.", path: ["body"] },
  );
export type SendBulkMessageInput = z.infer<typeof sendBulkMessageInputSchema>;

export const enrollContactsInWorkflowInputSchema = z.object({
  workflowId: z.string().uuid(),
  contactIds: crmBulkContactIdsSchema,
  /** One id per submit, so a double click can't enroll the same contacts twice. */
  requestId: z.string().uuid(),
});

export const setContactsCompanyInputSchema = z.object({
  contactIds: crmBulkContactIdsSchema,
  /** Null removes the company from every picked contact. */
  companyId: z.string().uuid().nullable(),
});

export const createOpportunitiesForContactsInputSchema = z.object({
  contactIds: crmBulkContactIdsSchema,
  stageId: z.string().uuid(),
});
