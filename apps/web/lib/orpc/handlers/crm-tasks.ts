import "server-only";
import { Temporal } from "temporal-polyfill";
import * as crmDb from "@systemcraft/db";
import {
  CrmContactNotFoundError,
  CrmTaskNotFoundError,
} from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/lib/workflows/dispatch";
import { assertFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";

/**
 * The db layer validates related ids inside the write's own transaction and
 * throws its own not-found errors; this translation maps them onto the
 * shared oRPC errors.
 */
function translateRelated(error: unknown): unknown {
  if (error instanceof crmDb.TaskContactNotFoundError) {
    return new CrmContactNotFoundError();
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

export const deleteTask = ownerProcedure.crm.deleteTask.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted task still succeeds.
    await crmDb.deleteTask(context.workspaceId, input.id);
    return { success: true as const };
  },
);
