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

/** Urgency for ordering tasks; none sorts after every ranked priority. */
export const CRM_TASK_PRIORITIES = [
  "none",
  "low",
  "medium",
  "high",
  "urgent",
] as const;
export const crmTaskPrioritySchema = z.enum(CRM_TASK_PRIORITIES);
export type CrmTaskPriority = z.infer<typeof crmTaskPrioritySchema>;

/** One column on a task board; terminal columns complete tasks on entry. */
export const crmTaskColumnSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  position: z.number().int(),
  terminal: z.boolean(),
});
export type CrmTaskColumn = z.infer<typeof crmTaskColumnSchema>;

/** A named task board with its columns in order. */
export const crmTaskBoardSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  position: z.number().int(),
  columns: z.array(crmTaskColumnSchema),
});
export type CrmTaskBoard = z.infer<typeof crmTaskBoardSchema>;

export const crmTaskBoardListSchema = z.object({
  boards: z.array(crmTaskBoardSchema),
});
export type CrmTaskBoardList = z.infer<typeof crmTaskBoardListSchema>;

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
  /** The board and column the task sits in; null until adoption. */
  boardId: z.string().uuid().nullable(),
  columnId: z.string().uuid().nullable(),
  /** Snapshot of the column's name at read time. */
  columnName: z.string().nullable(),
  priority: crmTaskPrioritySchema,
  assigneeId: z.string().uuid().nullish(),
  /** Snapshot of the assignee member's name at read time. */
  assigneeName: z.string().nullable(),
  contacts: z.array(crmTaskContactSchema),
  /** The workspace tags the task carries. */
  tagIds: z.array(z.string().uuid()),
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
  /** Omitted on create means the default board's first column. */
  columnId: z.string().uuid().optional(),
  priority: crmTaskPrioritySchema.optional(),
  /** The complete tag set when given; a missing key leaves tags untouched. */
  tagIds: z.array(z.string().uuid()).optional(),
});
export type SaveCrmTaskInput = z.infer<typeof saveCrmTaskSchema>;

/** Which slice of the task list to read; `boardId` scopes it to one board. */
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
  boardId: z.string().uuid().optional(),
});
export type CrmTaskListQuery = z.infer<typeof crmTaskListQuerySchema>;

/** Marks a task done or reopens it. */
export const setCrmTaskDoneInputSchema = z.object({
  id: z.string().uuid(),
  done: z.boolean(),
});
export type SetCrmTaskDoneInput = z.infer<typeof setCrmTaskDoneInputSchema>;

/**
 * Moves a task to another board column. Entering a terminal column stamps
 * `doneAt`; leaving one clears the timestamp.
 */
export const setCrmTaskColumnInputSchema = z.object({
  id: z.string().uuid(),
  columnId: z.string().uuid(),
});
export type SetCrmTaskColumnInput = z.infer<typeof setCrmTaskColumnInputSchema>;

export const createCrmTaskBoardSchema = z.object({
  name: z.string().trim().min(1, { error: "Give the board a name." }).max(120),
});
export type CreateCrmTaskBoardInput = z.infer<typeof createCrmTaskBoardSchema>;

export const renameCrmTaskBoardSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, { error: "Give the board a name." }).max(120),
});
export type RenameCrmTaskBoardInput = z.infer<typeof renameCrmTaskBoardSchema>;

export const deleteCrmTaskBoardSchema = z.object({
  id: z.string().uuid(),
});
export type DeleteCrmTaskBoardInput = z.infer<typeof deleteCrmTaskBoardSchema>;

export const createCrmTaskColumnSchema = z.object({
  boardId: z.string().uuid(),
  name: z.string().trim().min(1, { error: "Give the column a name." }).max(60),
});
export type CreateCrmTaskColumnInput = z.infer<
  typeof createCrmTaskColumnSchema
>;

export const renameCrmTaskColumnSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, { error: "Give the column a name." }).max(60),
});
export type RenameCrmTaskColumnInput = z.infer<
  typeof renameCrmTaskColumnSchema
>;

export const deleteCrmTaskColumnSchema = z.object({
  id: z.string().uuid(),
});
export type DeleteCrmTaskColumnInput = z.infer<
  typeof deleteCrmTaskColumnSchema
>;

/** The complete ordered column id list after a board drag. */
export const reorderCrmTaskColumnsSchema = z.object({
  boardId: z.string().uuid(),
  ids: z.array(z.string().uuid()),
});
export type ReorderCrmTaskColumnsInput = z.infer<
  typeof reorderCrmTaskColumnsSchema
>;

export const crmTaskActivityKindSchema = z.enum([
  "internal_comment",
  "customer_message",
]);
export const crmTaskActivityChannelSchema = z.enum(["email", "sms"]);
export const crmTaskActivityStatusSchema = z.enum(["sent", "failed"]);
export const crmTaskActivitySchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  contactId: z.string().uuid().nullable(),
  contactName: z.string().nullable(),
  kind: crmTaskActivityKindSchema,
  channel: crmTaskActivityChannelSchema.nullable(),
  status: crmTaskActivityStatusSchema,
  body: z.string(),
  error: z.string().nullable(),
  createdAt: z.string(),
});
export type CrmTaskActivity = z.infer<typeof crmTaskActivitySchema>;

export const createCrmTaskCommentSchema = z.object({
  taskId: z.string().uuid(),
  body: z.string().trim().min(1).max(5000),
});
export const sendCrmTaskMessageSchema = z.object({
  taskId: z.string().uuid(),
  contactId: z.string().uuid(),
  channel: crmTaskActivityChannelSchema,
  body: z.string().trim().min(1).max(5000),
});
