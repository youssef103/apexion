import "server-only";
import { getWorkspace, getWorkspaceFeaturePolicy, getWorkspaceFeatures, setWorkspaceSocialIntegration, updateWorkspaceFeaturePolicy, updateWorkspaceFeatures } from "@systemcraft/db";
import { featureFlagSchema, locationFeatureSchema, LocationFeaturePolicyConflictError } from "@systemcraft/shared";
import { socialProviderStatuses } from "@/lib/marketing/connectors/social/providers";
import { ownerProcedure } from "../procedures";

export const get = ownerProcedure.features.get.handler(async ({ context }) =>
  getWorkspaceFeatures(context.workspaceId),
);

export const update = ownerProcedure.features.update.handler(
  async ({ context, input }) =>
    updateWorkspaceFeatures(context.workspaceId, input),
);

export const updateSocialIntegration = ownerProcedure.features.updateSocialIntegration.handler(
  ({ context, input }) => setWorkspaceSocialIntegration(context.workspaceId, input.platform, input.enabled),
);

async function policy(workspaceId: string) {
  const [workspace, snapshot] = await Promise.all([
    getWorkspace(workspaceId), getWorkspaceFeaturePolicy(workspaceId),
  ]);
  if (!workspace) throw new LocationFeaturePolicyConflictError();
  return {
    workspaceId,
    workspaceName: workspace.name,
    ...snapshot,
    unconfiguredIntegrations: socialProviderStatuses()
      .filter((provider) => !provider.configured)
      .map((provider) => locationFeatureSchema.parse(`social:${provider.platform}`)),
  };
}

export const getPolicy = ownerProcedure.features.getPolicy.handler(({ context }) => policy(context.workspaceId));

export const updatePolicy = ownerProcedure.features.updatePolicy.handler(async ({ context, input }) => {
  if (input.workspaceId !== context.workspaceId) throw new LocationFeaturePolicyConflictError();
  const core = featureFlagSchema.safeParse(input.feature);
  const change = core.success
    ? { kind: "core" as const, patch: { [core.data]: input.enabled } }
    : input.feature.startsWith("social:")
      ? { kind: "social" as const, id: input.feature.slice(7), enabled: input.enabled }
      : { kind: "location" as const, id: input.feature, enabled: input.enabled };
  const saved = await updateWorkspaceFeaturePolicy(context.workspaceId, input.revision, change);
  if (!saved) throw new LocationFeaturePolicyConflictError();
  return policy(context.workspaceId);
});
