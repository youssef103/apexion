import "server-only";
import { getWorkspace } from "@systemcraft/db";
import { WorkspaceRequiredError } from "@systemcraft/shared";
import { integrationProcedure, requireScope } from "../procedures";

export const profile = integrationProcedure.externalApi.profile.handler(
  async ({ context }) => {
    requireScope(context, "profile:read");
    const workspace = await getWorkspace(context.workspaceId);
    if (!workspace) throw new WorkspaceRequiredError();
    return workspace;
  },
);

export const features = integrationProcedure.externalApi.features.handler(
  async ({ context }) => {
    requireScope(context, "features:read");
    return context.workspaceFeatures;
  },
);
