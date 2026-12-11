import "server-only";
import { Temporal } from "temporal-polyfill";
import * as crmDb from "@systemcraft/db";
import {
  CrmContactNotFoundError,
  CrmTagNotFoundError,
  CrmTaskBoardLastError,
  CrmTaskBoardNotFoundError,
  CrmTaskColumnLastError,
  CrmTaskNotFoundError,
} from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { decryptChannelCredentials } from "@/lib/channels/credentials";
import { sendToChannel } from "@/lib/channels/providers";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { sanitizeRichHtml } from "@/lib/rich-text/rich-text";

/**
 * The db layer validates related ids inside the write's own transaction and
 * throws its own not-found errors; this translation maps them onto the
 * shared oRPC errors.
 */
function translateRelated(error: unknown): unknown {
  if (error instanceof crmDb.TaskContactNotFoundError) {
    return new CrmContactNotFoundError();
  }
  if (error instanceof crmDb.TagNotFoundError) {
    return new CrmTagNotFoundError();
  }
  if (error instanceof crmDb.TaskBoardNotFoundError) {
    return new CrmTaskBoardNotFoundError();
  }
  if (error instanceof crmDb.LastTaskBoardError) {
    return new CrmTaskBoardLastError();
  }
  if (error instanceof crmDb.LastTaskColumnError) {
    return new CrmTaskColumnLastError();
  }
  return error;
}

/** The shared save's ISO instant as the db layer's `Instant`. */
function asInstant(
  dueAt: string | null | undefined,
): Temporal.Instant | null | undefined {
  if (dueAt === undefined) return undefined;
  return dueAt === null ? null : Temporal.Instant.from(dueAt);
}

export const listTasks = ownerProcedure.crm.listTasks.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return { tasks: await crmDb.listTasks(context.workspaceId, input) };
  },
);

export const getTask = ownerProcedure.crm.getTask.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const task = await crmDb.getTask(context.workspaceId, input.id);
    if (!task) throw new CrmTaskNotFoundError();
    return task;
  },
);

export const createTask = ownerProcedure.crm.createTask.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      const task = await crmDb.createTask(context.workspaceId, {
        ...input,
        dueAt: asInstant(input.dueAt),
      });
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "taskAdded",
        contactKey: task.id,
        data: { title: task.title },
      });
      return task;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const updateTask = ownerProcedure.crm.updateTask.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...update } = input;
    try {
      const task = await crmDb.updateTask(context.workspaceId, id, {
        ...update,
        dueAt: asInstant(update.dueAt),
      });
      if (!task) throw new CrmTaskNotFoundError();
      return task;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const setTaskDone = ownerProcedure.crm.setTaskDone.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const task = await crmDb.setTaskDone(
      context.workspaceId,
      input.id,
      input.done,
    );
    if (!task) throw new CrmTaskNotFoundError();
    if (input.done) {
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "taskCompleted",
        contactKey: task.id,
        data: { title: task.title },
      });
    }
    return task;
  },
);

/**
 * Moves a task between board columns. A workflow fires when the move into a
 * terminal column first completes the task.
 */
export const setTaskColumn = ownerProcedure.crm.setTaskColumn.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      const before = await crmDb.getTask(context.workspaceId, input.id);
      if (!before) throw new CrmTaskNotFoundError();
      const task = await crmDb.setTaskColumn(
        context.workspaceId,
        input.id,
        input.columnId,
      );
      if (!task) throw new CrmTaskNotFoundError();
      if (!before.doneAt && task.doneAt) {
        await dispatchWorkflowTriggers({
          workspaceId: context.workspaceId,
          triggerKind: "taskCompleted",
          contactKey: task.id,
          data: { title: task.title },
        });
      }
      return task;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const deleteTask = ownerProcedure.crm.deleteTask.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted task still succeeds.
    await crmDb.deleteTask(context.workspaceId, input.id);
    return { success: true as const };
  },
);

export const listTaskBoards = ownerProcedure.crm.listTaskBoards.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return { boards: await crmDb.listTaskBoards(context.workspaceId) };
  },
);

export const createTaskBoard = ownerProcedure.crm.createTaskBoard.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return crmDb.createTaskBoard(context.workspaceId, input);
  },
);

export const renameTaskBoard = ownerProcedure.crm.renameTaskBoard.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      const board = await crmDb.renameTaskBoard(
        context.workspaceId,
        input.id,
        input.name,
      );
      if (!board) throw new CrmTaskBoardNotFoundError();
      return board;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const deleteTaskBoard = ownerProcedure.crm.deleteTaskBoard.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      return await crmDb.deleteTaskBoard(context.workspaceId, input.id);
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const createTaskColumn = ownerProcedure.crm.createTaskColumn.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const column = await crmDb.createTaskColumn(context.workspaceId, input);
    if (!column) throw new CrmTaskBoardNotFoundError();
    return column;
  },
);

export const renameTaskColumn = ownerProcedure.crm.renameTaskColumn.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const renamed = await crmDb.renameTaskColumn(
      context.workspaceId,
      input.id,
      input.name,
    );
    if (!renamed) throw new CrmTaskBoardNotFoundError();
    return { success: true as const };
  },
);

export const deleteTaskColumn = ownerProcedure.crm.deleteTaskColumn.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      return await crmDb.deleteTaskColumn(context.workspaceId, input.id);
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const reorderTaskColumns = ownerProcedure.crm.reorderTaskColumns.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      const board = await crmDb.reorderTaskColumns(
        context.workspaceId,
        input.boardId,
        input.ids,
      );
      if (!board) throw new CrmTaskBoardNotFoundError();
      return board;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const listTaskActivities = ownerProcedure.crm.listTaskActivities.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return {
      activities: await crmDb.listTaskActivities(
        context.workspaceId,
        input.taskId,
      ),
    };
  },
);

export const createTaskComment = ownerProcedure.crm.createTaskComment.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    if (!context.membershipId) throw new Error("Owner membership is required.");
    const activity = await crmDb.createTaskComment(
      context.workspaceId,
      input.taskId,
      context.membershipId,
      sanitizeRichHtml(input.body),
    );
    if (!activity) throw new CrmTaskNotFoundError();
    return activity;
  },
);

export const sendTaskMessage = ownerProcedure.crm.sendTaskMessage.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const account = await crmDb.getChannelAccount(
      context.workspaceId,
      input.channel,
    );
    if (!account || !account.enabled)
      throw new Error("This channel is not connected.");
    const created = await crmDb.createTaskCustomerMessage(
      context.workspaceId,
      input.taskId,
      input.contactId,
      input.channel,
      input.body,
    );
    if (!created) throw new CrmTaskNotFoundError();
    try {
      const result = await sendToChannel({
        credentials: decryptChannelCredentials(account.credentials),
        to: created.recipient,
        text: input.body,
        attachmentUrls: [],
        attachmentMimes: [],
      });
      if (!result.ok) throw new Error(result.error);
      return created.activity;
    } catch (error) {
      await crmDb.failTaskActivity(
        context.workspaceId,
        created.activity.id,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  },
);
