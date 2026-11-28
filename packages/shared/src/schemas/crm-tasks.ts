import * as z from "zod";

// ---------------------------------------------------------------------------
// Tasks

export const CRM_TASK_TITLE_MAX_LENGTH = 200;

/** Server-computed from `doneAt` and `dueAt`; never part of an input. */
export const CRM_TASK_STATUSES = [
  "done",
  "overdue",
  "due_today",
  "upcoming",
  "no_due_date",
] as const;
export const crmTaskStatusSchema = z.enum(CRM_TASK_STATUSES);
export type CrmTaskStatus = z.infer<typeof crmTaskStatusSchema>;

/** A contact the task is associated with, as joined into the task record. */
export const crmTaskContactSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
});
export type CrmTaskContact = z.infer<typeof crmTaskContactSchema>;

export const crmTaskSchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(1, { error: "Give the task a title." })
    .max(CRM_TASK_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${CRM_TASK_TITLE_MAX_LENGTH} characters.`,
    }),
  description: z.string().trim().nullish(),
  dueAt: z.iso.datetime({ offset: true }).nullish(),
  doneAt: z.iso.datetime({ offset: true }).nullish(),
  status: crmTaskStatusSchema,
  assigneeId: z.string().uuid().nullish(),
  /** Snapshot of the assignee member's name at read time. */
  assigneeName: z.string().nullable(),
  contacts: z.array(crmTaskContactSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmTask = z.infer<typeof crmTaskSchema>;

/**
 * The owner's task edit. `contactIds` is the complete set when given, so a
 * given empty list clears the associations while a missing key leaves them.
 */
export const saveCrmTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, { error: "Give the task a title." })
    .max(CRM_TASK_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${CRM_TASK_TITLE_MAX_LENGTH} characters.`,
    }),
  description: z.string().trim().nullish(),
  dueAt: z.iso.datetime({ offset: true }).nullish(),
  assigneeId: z.string().uuid().nullish(),
  contactIds: z.array(z.string().uuid()).optional(),
});
export type SaveCrmTaskInput = z.infer<typeof saveCrmTaskSchema>;

/** Which slice of the task list to read. */
export const CRM_TASK_VIEWS = [
  "all",
  "due_today",
  "overdue",
  "upcoming",
] as const;
export const crmTaskViewSchema = z.enum(CRM_TASK_VIEWS);
export type CrmTaskView = z.infer<typeof crmTaskViewSchema>;

export const crmTaskListQuerySchema = z.object({
  view: crmTaskViewSchema.default("all"),
});
export type CrmTaskListQuery = z.infer<typeof crmTaskListQuerySchema>;

/** Marks a task done or reopens it. */
export const setCrmTaskDoneInputSchema = z.object({
  id: z.string().uuid(),
  done: z.boolean(),
});
export type SetCrmTaskDoneInput = z.infer<typeof setCrmTaskDoneInputSchema>;
