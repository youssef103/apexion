import "server-only";
import * as crmDb from "@systemcraft/db";
import { CrmSmartListNotFoundError } from "@systemcraft/shared";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

export const listSmartLists = ownerProcedure.crm.listSmartLists.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return { smartLists: await crmDb.listSmartLists(context.workspaceId) };
  },
);

export const createSmartList = ownerProcedure.crm.createSmartList.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return crmDb.createSmartList(context.workspaceId, input);
  },
);

export const updateSmartList = ownerProcedure.crm.updateSmartList.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...save } = input;
    const smartList = await crmDb.updateSmartList(
      context.workspaceId,
      id,
      save,
    );
    if (!smartList) throw new CrmSmartListNotFoundError();
    return smartList;
  },
);

export const duplicateSmartList = ownerProcedure.crm.duplicateSmartList.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const smartList = await crmDb.duplicateSmartList(
      context.workspaceId,
      input.id,
    );
    if (!smartList) throw new CrmSmartListNotFoundError();
    return smartList;
  },
);

export const reorderSmartLists = ownerProcedure.crm.reorderSmartLists.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      await crmDb.reorderSmartLists(context.workspaceId, input.ids);
    } catch (error) {
      if (error instanceof crmDb.SmartListNotFoundError) {
        throw new CrmSmartListNotFoundError();
      }
      throw error;
    }
    return { smartLists: await crmDb.listSmartLists(context.workspaceId) };
  },
);

export const deleteSmartList = ownerProcedure.crm.deleteSmartList.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted list still succeeds.
    await crmDb.deleteSmartList(context.workspaceId, input.id);
    return { success: true as const };
  },
);
