import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  crmCompanyDeleteErrors,
  crmCompanyErrors,
  crmContactErrors,
  crmCustomFieldErrors,
  crmImportRunErrors,
  crmMergeErrors,
  crmNoteErrors,
  crmOpportunityErrors,
  crmSmartListErrors,
  crmStageErrors,
  crmTagErrors,
  crmTaskErrors,
  ConversationContactMissingError,
  conversationErrors,
  conversationReplyErrors,
  EmailConversationUnavailableError,
  CrmCustomFieldNotFoundError,
  ownerErrors,
  avatarErrors,
} from "../errors";
import {
  conversationDetailSchema,
  conversationSummarySchema,
} from "../schemas/conversation";
import {
  contactReplyChannelsSchema,
  startEmailConversationInputSchema,
} from "../schemas/contact-reply";
import {
  createAvatarUploadSchema,
  avatarUploadSchema,
  confirmAvatarUploadSchema,
} from "../schemas/widget";
import {
  crmDashboardOpportunityRangeSchema,
  crmOpportunityListResultSchema,
  crmOpportunityQuerySchema,
  saveFullCrmOpportunitySchema,
} from "../schemas/crm-opportunities";
import {
  crmCompanySchema,
  crmContactSchema,
  crmOpportunitySchema,
  crmSettingsSchema,
  mergeCrmContactsInputSchema,
  saveCrmCompanySchema,
  saveCrmContactSchema,
  saveCrmSettingsSchema,
} from "../schemas/crm";
import {
  crmBulkResultSchema,
  createOpportunitiesForContactsInputSchema,
  enrollContactsInWorkflowInputSchema,
  previewBulkMessageInputSchema,
  previewBulkMessageResultSchema,
  sendBulkMessageInputSchema,
  setContactsCompanyInputSchema,
} from "../schemas/crm-bulk";
import {
  crmTagSchema,
  saveCrmTagSchema,
  setContactTagsInputSchema,
} from "../schemas/crm-tags";
import {
  crmCustomFieldSchema,
  saveCrmCustomFieldSchema,
  setContactCustomValuesInputSchema,
  updateCrmCustomFieldSchema,
} from "../schemas/crm-custom-fields";
import {
  crmTaskSchema,
  crmTaskListQuerySchema,
  saveCrmTaskSchema,
  setCrmTaskDoneInputSchema,
  setCrmTaskColumnInputSchema,
  createCrmTaskBoardSchema,
  renameCrmTaskBoardSchema,
  deleteCrmTaskBoardSchema,
  createCrmTaskColumnSchema,
  renameCrmTaskColumnSchema,
  deleteCrmTaskColumnSchema,
  crmTaskBoardListSchema,
  crmTaskBoardSchema,
  crmTaskColumnSchema,
  reorderCrmTaskColumnsSchema,
  crmTaskActivitySchema,
  createCrmTaskCommentSchema,
  sendCrmTaskMessageSchema,
} from "../schemas/crm-tasks";
import {
  createCrmNoteSchema,
  crmNoteListQuerySchema,
  crmNoteSchema,
  saveCrmNoteSchema,
} from "../schemas/crm-notes";
import { crmAuditEventSchema } from "../schemas/crm-audit";
import {
  crmContactListQuerySchema,
  crmListQuerySchema,
  crmSmartListSchema,
  reorderCrmSmartListsInputSchema,
  saveCrmSmartListSchema,
} from "../schemas/crm-smart-lists";
import {
  completeCrmImportRunSchema,
  crmImportRunSchema,
  startCrmImportRunSchema,
} from "../schemas/crm-imports";

export {
  crmCompanySchema,
  type CrmCompany,
  crmContactSchema,
  type CrmContact,
  crmContactEmailEntrySchema,
  type CrmContactEmailEntry,
  crmContactPhoneEntrySchema,
  type CrmContactPhoneEntry,
  crmContactTypeSchema,
  type CrmContactType,
  crmOpportunitySchema,
  type CrmOpportunity,
  crmSettingsSchema,
  type CrmSettings,
  saveCrmCompanySchema,
  type SaveCrmCompanyInput,
  saveCrmContactSchema,
  type SaveCrmContactInput,
  saveCrmOpportunitySchema,
  type SaveCrmOpportunityInput,
  saveCrmSettingsSchema,
  type SaveCrmSettingsInput,
} from "../schemas/crm";

const crmIdInput = z.object({ id: z.string().uuid() });

export const crmCompanyListSchema = z.object({
  companies: z.array(crmCompanySchema),
  /** Full count after filters, before pagination. */
  total: z.number().int(),
  pageCount: z.number().int().min(1),
});
export type CrmCompanyList = z.infer<typeof crmCompanyListSchema>;

export const crmContactListSchema = z.object({
  contacts: z.array(crmContactSchema),
  /** Full count after filters, before pagination. */
  total: z.number().int(),
  pageCount: z.number().int().min(1),
});
export type CrmContactList = z.infer<typeof crmContactListSchema>;

export const crmOpportunityListSchema = z.object({
  opportunities: z.array(crmOpportunitySchema),
});
export type CrmOpportunityList = z.infer<typeof crmOpportunityListSchema>;

export const crmTagListSchema = z.object({
  tags: z.array(crmTagSchema),
});
export type CrmTagList = z.infer<typeof crmTagListSchema>;

export const crmCustomFieldListSchema = z.object({
  customFields: z.array(crmCustomFieldSchema),
});
export type CrmCustomFieldList = z.infer<typeof crmCustomFieldListSchema>;

export const crmTaskListSchema = z.object({
  tasks: z.array(crmTaskSchema),
});
export type CrmTaskList = z.infer<typeof crmTaskListSchema>;

export const crmNoteListSchema = z.object({
  notes: z.array(crmNoteSchema),
});
export type CrmNoteList = z.infer<typeof crmNoteListSchema>;

export const crmAuditEventListSchema = z.object({
  events: z.array(crmAuditEventSchema),
});
export type CrmAuditEventList = z.infer<typeof crmAuditEventListSchema>;

export const crmSmartListListSchema = z.object({
  smartLists: z.array(crmSmartListSchema),
});
export type CrmSmartListList = z.infer<typeof crmSmartListListSchema>;

export const crmImportRunListSchema = z.object({
  importRuns: z.array(crmImportRunSchema),
});
export type CrmImportRunList = z.infer<typeof crmImportRunListSchema>;

const crmDeleteResultSchema = z.object({ success: z.literal(true) });

/** A confirmed contact image: its storage key and public URL. */
export const contactImageSchema = z.object({
  key: z.string(),
  url: z.string(),
});
export type ContactImage = z.infer<typeof contactImageSchema>;

/**
 * Owner (dashboard) operations. Workspace identity comes from the
 * `ownerProcedure` context; never from these inputs. The opportunity's and
 * contact's owner are set by the handler from that context too.
 *
 * Handoff: register `crm: crmContract` in
 * `packages/shared/src/contract.ts` and wire its handlers in
 * `apps/web/lib/orpc/router.ts` once the handlers exist.
 */
export const crmContract = {
  getSettings: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/settings",
        summary: "Get the workspace's CRM settings",
        tags: ["CRM"],
      }),
    )
    .output(crmSettingsSchema),
  updateSettings: oc
    .errors(crmStageErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/settings",
        summary: "Update the workspace's CRM settings",
        description:
          "When stages are given, the list is the complete ordered set: renames, moves, additions and removals land as one atomic update. A stage that still holds opportunities can't be removed.",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmSettingsSchema)
    .output(crmSettingsSchema),
  listCompanies: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/companies",
        summary: "List the workspace's companies",
        description:
          "Paginated table query: an optional search, a smart-list filter AST, an optional sort, and a page.",
        tags: ["CRM"],
      }),
    )
    .input(crmListQuerySchema)
    .output(crmCompanyListSchema),
  createCompany: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/companies",
        summary: "Create a company",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmCompanySchema)
    .output(crmCompanySchema),
  updateCompany: oc
    .errors(crmCompanyErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/companies/{id}",
        summary: "Edit a company",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmCompanySchema.shape))
    .output(crmCompanySchema),
  deleteCompany: oc
    .errors(crmCompanyDeleteErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/companies/{id}",
        summary: "Delete a company",
        description:
          "Fails while the company still has contacts or opportunities attached to it.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),
  listContacts: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts",
        summary: "List the workspace's contacts",
        description:
          "Paginated table query: an optional search, a smart-list filter AST, an optional sort, and a page. The handler translates the filter AST into database queries.",
        tags: ["CRM"],
      }),
    )
    .input(crmContactListQuerySchema)
    .output(crmContactListSchema),
  createContact: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts",
        summary: "Create a contact",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmContactSchema)
    .output(crmContactSchema),
  updateContact: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/contacts/{id}",
        summary: "Edit a contact",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmContactSchema.shape))
    .output(crmContactSchema),
  setContactDnd: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "PATCH",
        path: "/crm/contacts/{id}/dnd",
        summary: "Change a contact's Do Not Disturb switches",
        description:
          "Changes only the switches sent; every other contact field is left as it is.",
        tags: ["CRM"],
      }),
    )
    .input(
      crmIdInput
        .extend({
          dnd: z.boolean().optional(),
          dndEmail: z.boolean().optional(),
          dndSms: z.boolean().optional(),
        })
        .refine(
          (input) =>
            input.dnd !== undefined ||
            input.dndEmail !== undefined ||
            input.dndSms !== undefined,
          { error: "Send at least one Do Not Disturb switch." },
        ),
    )
    .output(crmContactSchema),
  deleteContact: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/contacts/{id}",
        summary: "Delete a contact",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),
  restoreContact: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/{id}/restore",
        summary: "Restore a deleted contact",
        description:
          "Clears the delete tombstone; the record returns to every list.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmContactSchema),
  getContact: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts/{id}",
        summary: "Get one CRM contact",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmContactSchema),
  listContactConversations: oc
    .errors({ ...crmContactErrors, ...conversationErrors })
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts/{contactId}/conversations",
        summary: "List a contact's linked conversations",
        tags: ["CRM"],
      }),
    )
    .input(z.object({ contactId: z.string().uuid() }))
    .output(z.object({ conversations: z.array(conversationSummarySchema) })),
  getLinkedConversation: oc
    .errors({ ...crmContactErrors, ...conversationErrors })
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts/{contactId}/conversations/{conversationId}",
        summary: "Get a linked conversation's full thread",
        tags: ["CRM"],
      }),
    )
    .input(
      z.object({
        contactId: z.string().uuid(),
        conversationId: z.string().uuid(),
      }),
    )
    .output(conversationDetailSchema),
  linkConversation: oc
    .errors({ ...crmContactErrors, ...conversationErrors })
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/{contactId}/conversations/{conversationId}/link",
        summary: "Link an inbox conversation to a CRM contact",
        tags: ["CRM"],
      }),
    )
    .input(
      z.object({
        contactId: z.string().uuid(),
        conversationId: z.string().uuid(),
      }),
    )
    .output(conversationDetailSchema),
  unlinkConversation: oc
    .errors({ ...crmContactErrors, ...conversationErrors })
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/{contactId}/conversations/{conversationId}/unlink",
        summary: "Unlink an inbox conversation from a CRM contact",
        tags: ["CRM"],
      }),
    )
    .input(
      z.object({
        contactId: z.string().uuid(),
        conversationId: z.string().uuid(),
      }),
    )
    .output(crmDeleteResultSchema),
  replyChannels: oc
    .errors({ ...crmContactErrors, ...conversationErrors })
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts/{contactId}/reply-channels",
        summary: "List the channels a contact can be answered on",
        description:
          "One option per channel, with the open conversation to reply in, the Do Not Disturb switch that blocks it, and the channel the contact used last (the default).",
        tags: ["CRM"],
      }),
    )
    .input(z.object({ contactId: z.string().uuid() }))
    .output(contactReplyChannelsSchema),
  startEmailConversation: oc
    .errors({
      ...crmContactErrors,
      ...conversationReplyErrors,
      [EmailConversationUnavailableError.code]:
        EmailConversationUnavailableError,
    })
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/{contactId}/email-conversations",
        summary: "Start a new email conversation with a contact",
        description:
          "Sends from the workspace's default mailbox to the contact's first email address. The message can be rich: bodyHtml is sanitized on the server (paragraphs, bold, italic, underline, lists, headings, quotes and http(s)/mailto links only) and sent with a plain-text version, and merge fields are filled in for the contact. cc and bcc take up to 10 addresses each; fromName overrides the mailbox's sender name. Refused when the contact has email Do Not Disturb on.",
        tags: ["CRM"],
      }),
    )
    .input(startEmailConversationInputSchema)
    .output(conversationDetailSchema),
  createContactFromConversation: oc
    .errors({
      ...crmContactErrors,
      ...conversationErrors,
      [ConversationContactMissingError.code]: ConversationContactMissingError,
    })
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/from-conversation",
        summary: "Create a CRM contact from an inbox conversation",
        description:
          "Creates a contact from the visitor's saved details and links every unlinked conversation of that visitor to it. When a contact already has the same email or phone, nothing is created and the existing contacts are returned instead, unless `force` is set.",
        tags: ["CRM"],
      }),
    )
    .input(
      z.object({
        conversationId: z.string().uuid(),
        /** Create a new contact even when existing ones match the details. */
        force: z.boolean().optional(),
      }),
    )
    .output(
      z.object({
        created: crmContactSchema.nullable(),
        matches: z.array(crmContactSchema),
      }),
    ),
  mergeContacts: oc
    .errors(crmMergeErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/merge",
        summary: "Merge two contacts into the survivor",
        description:
          "The loser is deleted and its values move to the survivor. `picks` decides which side keeps each contested field; unpicked fields keep the survivor's value.",
        tags: ["CRM"],
      }),
    )
    .input(mergeCrmContactsInputSchema)
    .output(crmContactSchema),
  createContactImageUpload: oc
    .errors(avatarErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contact-images/uploads",
        summary: "Get a presigned URL for uploading a contact image",
        tags: ["CRM"],
      }),
    )
    .input(createAvatarUploadSchema)
    .output(avatarUploadSchema),
  confirmContactImageUpload: oc
    .errors(avatarErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contact-images",
        summary: "Check an uploaded contact image and get its public URL",
        description:
          "Checks the stored object's size and type. Calling it again with a saved key re-resolves that key's URL.",
        tags: ["CRM"],
      }),
    )
    .input(confirmAvatarUploadSchema)
    .output(contactImageSchema),
  listOpportunities: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/opportunities",
        summary: "List the workspace's opportunities",
        tags: ["CRM"],
      }),
    )
    .input(crmOpportunityQuerySchema.optional())
    .output(crmOpportunityListResultSchema),
  listDashboardOpportunities: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/dashboard/opportunities",
        summary: "List opportunity reporting data for a date range",
        tags: ["CRM"],
      }),
    )
    .input(crmDashboardOpportunityRangeSchema)
    .output(
      z.array(
        crmOpportunitySchema.pick({
          status: true,
          stageName: true,
          amount: true,
          source: true,
          createdAt: true,
        }),
      ),
    ),
  createOpportunity: oc
    .errors(crmOpportunityErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/opportunities",
        summary: "Create an opportunity",
        tags: ["CRM"],
      }),
    )
    .input(saveFullCrmOpportunitySchema)
    .output(crmOpportunitySchema),
  updateOpportunity: oc
    .errors(crmOpportunityErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/opportunities/{id}",
        summary: "Edit an opportunity",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveFullCrmOpportunitySchema.shape))
    .output(crmOpportunitySchema),
  deleteOpportunity: oc
    .errors(crmOpportunityErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/opportunities/{id}",
        summary: "Delete an opportunity",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),

  // -- Tags -----------------------------------------------------------------

  listTags: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/tags",
        summary: "List the workspace's tags",
        tags: ["CRM"],
      }),
    )
    .output(crmTagListSchema),
  createTag: oc
    .errors(crmTagErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/tags",
        summary: "Create a tag",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmTagSchema)
    .output(crmTagSchema),
  updateTag: oc
    .errors(crmTagErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/tags/{id}",
        summary: "Edit a tag",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmTagSchema.shape))
    .output(crmTagSchema),
  deleteTag: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/tags/{id}",
        summary: "Delete a tag",
        description:
          "Idempotent: deleting an already-deleted tag succeeds, so stale dashboards don't error.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),
  setContactTags: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/contacts/{id}/tags",
        summary: "Set a contact's tags",
        description:
          "The tag list is the complete set: it replaces all of the contact's tags, so an empty list removes every one of them.",
        tags: ["CRM"],
      }),
    )
    .input(setContactTagsInputSchema)
    .output(crmContactSchema),

  // -- Custom fields --------------------------------------------------------

  listCustomFields: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/custom-fields",
        summary: "List the workspace's custom fields",
        tags: ["CRM"],
      }),
    )
    .output(crmCustomFieldListSchema),
  createCustomField: oc
    .errors(crmCustomFieldErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/custom-fields",
        summary: "Create a custom field",
        description:
          "The type is fixed at creation time; the slug is derived from the name by the server.",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmCustomFieldSchema)
    .output(crmCustomFieldSchema),
  updateCustomField: oc
    .errors(crmCustomFieldErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/custom-fields/{id}",
        summary: "Edit a custom field",
        description:
          "Renames the field; its type never changes after creation.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(updateCrmCustomFieldSchema.shape))
    .output(crmCustomFieldSchema),
  archiveCustomField: oc
    .errors(crmCustomFieldErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/custom-fields/{id}/archive",
        summary: "Archive a custom field",
        description:
          "Archived fields keep their stored values but leave the edit forms and filters.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmCustomFieldSchema),
  deleteCustomField: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/custom-fields/{id}",
        summary: "Delete a custom field",
        description:
          "Deletes the field and its stored values with it. Idempotent.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),
  setContactCustomValues: oc
    .errors({
      ...crmContactErrors,
      [CrmCustomFieldNotFoundError.code]: CrmCustomFieldNotFoundError,
    })
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/contacts/{id}/custom-values",
        summary: "Set a contact's custom values",
        description:
          "The value list is the complete set: it replaces all of the contact's values, so an empty list clears every one of them. Values reference the workspace's non-archived custom fields.",
        tags: ["CRM"],
      }),
    )
    .input(setContactCustomValuesInputSchema)
    .output(crmContactSchema),

  // -- Tasks ----------------------------------------------------------------

  listTasks: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/tasks",
        summary: "List the workspace's tasks",
        description:
          "A slice of the task list: all, due today, overdue or upcoming. Each task's status is computed by the server.",
        tags: ["CRM"],
      }),
    )
    .input(crmTaskListQuerySchema)
    .output(crmTaskListSchema),
  getTask: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/tasks/{id}",
        summary: "Read a task",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmTaskSchema),
  createTask: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/tasks",
        summary: "Create a task",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmTaskSchema)
    .output(crmTaskSchema),
  updateTask: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/tasks/{id}",
        summary: "Edit a task",
        description:
          "The contact list is the complete set when given; a missing key leaves the associations untouched.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmTaskSchema.shape))
    .output(crmTaskSchema),
  setTaskDone: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/tasks/{id}/done",
        summary: "Mark a task done or reopen it",
        tags: ["CRM"],
      }),
    )
    .input(setCrmTaskDoneInputSchema)
    .output(crmTaskSchema),
  setTaskColumn: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/tasks/{id}/column",
        summary: "Move a task to another board column",
        description:
          "Entering a terminal column stamps `doneAt`; leaving one clears the timestamp.",
        tags: ["CRM"],
      }),
    )
    .input(setCrmTaskColumnInputSchema)
    .output(crmTaskSchema),
  deleteTask: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/tasks/{id}",
        summary: "Delete a task",
        description: "Idempotent.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),

  // -- Task boards ----------------------------------------------------------
  listTaskBoards: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/task-boards",
        summary: "List the workspace's task boards with their columns",
        tags: ["CRM"],
      }),
    )
    .output(crmTaskBoardListSchema),
  createTaskBoard: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/task-boards",
        summary: "Create a task board with default columns",
        tags: ["CRM"],
      }),
    )
    .input(createCrmTaskBoardSchema)
    .output(crmTaskBoardSchema),
  renameTaskBoard: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/task-boards/{id}",
        summary: "Rename a task board",
        tags: ["CRM"],
      }),
    )
    .input(renameCrmTaskBoardSchema)
    .output(crmTaskBoardSchema),
  deleteTaskBoard: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/task-boards/{id}",
        summary: "Delete a task board, moving its tasks to another board",
        tags: ["CRM"],
      }),
    )
    .input(deleteCrmTaskBoardSchema)
    .output(crmDeleteResultSchema),

  // -- Task board columns -----------------------------------------------------
  createTaskColumn: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/task-columns",
        summary: "Add a column to a task board",
        tags: ["CRM"],
      }),
    )
    .input(createCrmTaskColumnSchema)
    .output(crmTaskColumnSchema),
  renameTaskColumn: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/task-columns/{id}",
        summary: "Rename a task board column",
        tags: ["CRM"],
      }),
    )
    .input(renameCrmTaskColumnSchema)
    .output(crmDeleteResultSchema),
  deleteTaskColumn: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/task-columns/{id}",
        summary:
          "Delete a column, moving its tasks to the board's first remaining column",
        tags: ["CRM"],
      }),
    )
    .input(deleteCrmTaskColumnSchema)
    .output(crmDeleteResultSchema),
  reorderTaskColumns: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/task-boards/{boardId}/columns/reorder",
        summary: "Reorder the columns on a task board",
        description:
          "The id list is the complete ordered set; positions are renumbered from left to right.",
        tags: ["CRM"],
      }),
    )
    .input(reorderCrmTaskColumnsSchema)
    .output(crmTaskBoardSchema),
  listTaskActivities: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/tasks/{taskId}/activities",
        summary: "List task activity",
        tags: ["CRM"],
      }),
    )
    .input(z.object({ taskId: z.string().uuid() }))
    .output(z.object({ activities: z.array(crmTaskActivitySchema) })),
  createTaskComment: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/tasks/{taskId}/comments",
        summary: "Add an internal task comment",
        tags: ["CRM"],
      }),
    )
    .input(createCrmTaskCommentSchema)
    .output(crmTaskActivitySchema),
  sendTaskMessage: oc
    .errors(crmTaskErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/tasks/{taskId}/messages",
        summary: "Send a customer task message",
        tags: ["CRM"],
      }),
    )
    .input(sendCrmTaskMessageSchema)
    .output(crmTaskActivitySchema),

  // -- Notes ----------------------------------------------------------------

  listContactNotes: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/contacts/{contactId}/notes",
        summary: "List a contact's notes",
        tags: ["CRM"],
      }),
    )
    .input(crmNoteListQuerySchema)
    .output(crmNoteListSchema),
  createNote: oc
    .errors(crmNoteErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/{contactId}/notes",
        summary: "Create a note on a contact",
        tags: ["CRM"],
      }),
    )
    .input(createCrmNoteSchema)
    .output(crmNoteSchema),
  updateNote: oc
    .errors(crmNoteErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/notes/{id}",
        summary: "Edit a note",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmNoteSchema.shape))
    .output(crmNoteSchema),
  deleteNote: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/notes/{id}",
        summary: "Delete a note",
        description: "Idempotent.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),

  // -- Audit ----------------------------------------------------------------

  listAuditEvents: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/audit-events",
        summary: "List the workspace's audit events",
        description: "Newest first.",
        tags: ["CRM"],
      }),
    )
    .output(crmAuditEventListSchema),

  // -- Smart lists ----------------------------------------------------------

  listSmartLists: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/smart-lists",
        summary: "List the workspace's smart lists",
        description:
          "Ordered by position. The implicit all-contacts view has no row here.",
        tags: ["CRM"],
      }),
    )
    .output(crmSmartListListSchema),
  createSmartList: oc
    .errors(crmSmartListErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/smart-lists",
        summary: "Create a smart list",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmSmartListSchema)
    .output(crmSmartListSchema),
  updateSmartList: oc
    .errors(crmSmartListErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/smart-lists/{id}",
        summary: "Edit a smart list",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmSmartListSchema.shape))
    .output(crmSmartListSchema),
  duplicateSmartList: oc
    .errors(crmSmartListErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/smart-lists/{id}/duplicate",
        summary: "Duplicate a smart list",
        description:
          "Creates a copy named after the original, inserted right below it.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmSmartListSchema),
  reorderSmartLists: oc
    .errors(crmSmartListErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/smart-lists/reorder",
        summary: "Reorder the workspace's smart lists",
        description:
          "The id list is the complete ordered set; positions are renumbered from the top.",
        tags: ["CRM"],
      }),
    )
    .input(reorderCrmSmartListsInputSchema)
    .output(crmSmartListListSchema),
  deleteSmartList: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/smart-lists/{id}",
        summary: "Delete a smart list",
        description: "Idempotent.",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmDeleteResultSchema),

  // -- Import runs ----------------------------------------------------------

  listImportRuns: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/imports",
        summary: "List the workspace's import runs",
        tags: ["CRM"],
      }),
    )
    .output(crmImportRunListSchema),
  getImportRun: oc
    .errors(crmImportRunErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/imports/{id}",
        summary: "Read an import run",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmImportRunSchema),
  startImportRun: oc
    .errors(crmImportRunErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/imports",
        summary: "Start an import run",
        description:
          "Creates the run row in the running state; the file's rows are processed after it. Only one run per workspace is active at a time.",
        tags: ["CRM"],
      }),
    )
    .input(startCrmImportRunSchema)
    .output(crmImportRunSchema),
  completeImportRun: oc
    .errors(crmImportRunErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/imports/{id}/complete",
        summary: "Record an import run's result",
        description:
          "Internal completion report: counts and failed rows. The status derives from the counts unless it's given.",
        tags: ["CRM"],
      }),
    )
    .input(completeCrmImportRunSchema)
    .output(crmImportRunSchema),
  previewBulkMessage: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/bulk/message-preview",
        summary:
          "Check which of up to 50 contacts an SMS, WhatsApp or email can reach",
        description:
          "Read-only. Reports per contact whether a bulk message would be sent or skipped, and why (Do Not Disturb, no address, channel off or not connected, no open conversation for SMS and WhatsApp). Nothing is sent.",
        tags: ["CRM"],
      }),
    )
    .input(previewBulkMessageInputSchema)
    .output(previewBulkMessageResultSchema),
  sendBulkMessage: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/bulk/messages",
        summary: "Send one SMS, WhatsApp or email message to up to 50 contacts",
        description:
          "Email starts a thread from the default mailbox; SMS and WhatsApp reply in the contact's open conversation on that channel. Contacts with Do Not Disturb on, without an address or without an open conversation are skipped, and the result lists every contact's outcome. Messages are queued for delivery, so a later provider failure shows in the inbox. For email, bodyHtml (sanitized on the server) and fromName are accepted; merge fields are filled in per contact, and there is no cc or bcc.",
        tags: ["CRM"],
      }),
    )
    .input(sendBulkMessageInputSchema)
    .output(crmBulkResultSchema),
  enrollContactsInWorkflow: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/bulk/workflow-enrollments",
        summary: "Enroll up to 50 contacts in a published workflow",
        description:
          "Queues one enrollment per contact in the chosen published workflow, as if its trigger fired for them. A workflow that isn't published skips every contact.",
        tags: ["CRM"],
      }),
    )
    .input(enrollContactsInWorkflowInputSchema)
    .output(crmBulkResultSchema),
  setContactsCompany: oc
    .errors(crmContactErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/bulk/company",
        summary: "Set or clear the company of up to 50 contacts",
        description:
          "Pass a company id to associate every picked contact with it, or null to remove their company. Other contact fields are left as they are.",
        tags: ["CRM"],
      }),
    )
    .input(setContactsCompanyInputSchema)
    .output(crmBulkResultSchema),
  createOpportunitiesForContacts: oc
    .errors({ ...crmOpportunityErrors, ...crmStageErrors })
    .meta(
      openapi({
        method: "POST",
        path: "/crm/contacts/bulk/opportunities",
        summary:
          "Create one open opportunity per contact, in a pipeline stage, for up to 50 contacts",
        description:
          "Each opportunity is titled with the contact's name, linked to that contact and its company, and placed in the chosen stage.",
        tags: ["CRM"],
      }),
    )
    .input(createOpportunitiesForContactsInputSchema)
    .output(crmBulkResultSchema),
};
