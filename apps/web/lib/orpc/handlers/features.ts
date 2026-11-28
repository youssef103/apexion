import "server-only";
import { getWorkspaceFeatures, updateWorkspaceFeatures } from "@systemcraft/db";
import { ownerProcedure } from "../procedures";

export const get = ownerProcedure.features.get.handler(async ({ context }) =>
  getWorkspaceFeatures(context.workspaceId),
);

export const update = ownerProcedure.features.update.handler(
  async ({ context, input }) =>
    updateWorkspaceFeatures(context.workspaceId, input),
);
