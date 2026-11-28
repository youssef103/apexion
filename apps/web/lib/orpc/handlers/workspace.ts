import "server-only";
import {
  getWorkspace,
  recordSettingsAudit,
  updateWorkspaceProfile,
} from "@systemcraft/db";
import { WorkspaceRequiredError } from "@systemcraft/shared";
import { managerProcedure, ownerProcedure } from "../procedures";

export const get = ownerProcedure.workspace.get.handler(async ({ context }) => {
  const workspace = await getWorkspace(context.workspaceId);
  if (!workspace) throw new WorkspaceRequiredError();
  return workspace;
});

export const update = managerProcedure.workspace.update.handler(
  async ({ context, input }) => {
    const workspace = await updateWorkspaceProfile(context.workspaceId, input);
    await recordSettingsAudit(context.workspaceId, {
      name: "Business profile",
      module: "settings",
      action: "updated",
      actor: { id: context.member.id, name: context.member.name },
    });
    return workspace;
  },
);
