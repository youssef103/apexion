import "server-only";
import { getWorkspace, getWorkspaceFeaturePolicy, getWorkspaceFeatures, replaceWorkspaceFeaturePolicy, setWorkspaceSocialIntegration, updateWorkspaceFeatures } from "@systemcraft/db";
import {
  applyLocationFeatureChanges,
  previewLocationFeatureChanges,
  locationFeatureSchema,
  LocationFeaturePolicyConflictError,
  type LocationFeatureChange,
  type LocationFeatureId,
} from "@systemcraft/shared";
import { mailboxOAuthConfigured } from "@/features/mailboxes/server";
import { googleCalendarOAuthConfigured } from "@/lib/google-calendar/oauth";
import { socialProviderStatuses } from "@/lib/marketing/connectors/social/providers";
import { microsoftCalendarOAuthConfigured } from "@/lib/microsoft-calendar/oauth";
import { assertIntegrationsConfigured } from "../feature-guard";
import { ownerProcedure } from "../procedures";

export const get = ownerProcedure.features.get.handler(async ({ context }) =>
  getWorkspaceFeatures(context.workspaceId),
);

/** Throws when any of these features is an integration the server has no keys for. */
function assertConfigured(enabling: readonly LocationFeatureId[]): void {
  assertIntegrationsConfigured(enabling, unconfiguredIntegrations());
}

export const update = ownerProcedure.features.update.handler(
  async ({ context, input }) => {
    const enabling = Object.entries(input).flatMap(([key, value]) => {
      const parsed = locationFeatureSchema.safeParse(key);
      return value === true && parsed.success ? [parsed.data] : [];
    });
    assertConfigured(enabling);
    return updateWorkspaceFeatures(context.workspaceId, input);
  },
);

export const updateSocialIntegration = ownerProcedure.features.updateSocialIntegration.handler(
  ({ context, input }) => {
    if (input.enabled) assertConfigured([locationFeatureSchema.parse(`social:${input.platform}`)]);
    return setWorkspaceSocialIntegration(context.workspaceId, input.platform, input.enabled);
  },
);

/** Integrations this server has no keys for, so they can't be turned on. */
function unconfiguredIntegrations(): LocationFeatureId[] {
  const missing: LocationFeatureId[] = socialProviderStatuses()
    .filter((provider) => !provider.configured)
    .map((provider) => locationFeatureSchema.parse(`social:${provider.platform}`));
  if (!mailboxOAuthConfigured("outlook")) missing.push("mailboxOutlook");
  if (!mailboxOAuthConfigured("google")) missing.push("mailboxGoogle");
  if (!mailboxOAuthConfigured("yahoo")) missing.push("mailboxYahoo");
  if (!googleCalendarOAuthConfigured()) missing.push("calendarGoogle");
  if (!microsoftCalendarOAuthConfigured()) missing.push("calendarMicrosoft");
  return missing;
}

async function policy(workspaceId: string) {
  const [workspace, snapshot] = await Promise.all([
    getWorkspace(workspaceId), getWorkspaceFeaturePolicy(workspaceId),
  ]);
  if (!workspace) throw new LocationFeaturePolicyConflictError();
  return { workspaceId, workspaceName: workspace.name, ...snapshot, unconfiguredIntegrations: unconfiguredIntegrations() };
}

async function save(workspaceId: string, input: { workspaceId: string; revision: string; changes: readonly LocationFeatureChange[] }) {
  if (input.workspaceId !== workspaceId) throw new LocationFeaturePolicyConflictError();
  assertConfigured(input.changes.filter((change) => change.enabled).map((change) => change.feature));
  const saved = await replaceWorkspaceFeaturePolicy(workspaceId, input.revision, (current) =>
    applyLocationFeatureChanges(current, input.changes),
  );
  if (!saved) throw new LocationFeaturePolicyConflictError();
  return policy(workspaceId);
}

export const getPolicy = ownerProcedure.features.getPolicy.handler(({ context }) => policy(context.workspaceId));

export const updatePolicy = ownerProcedure.features.updatePolicy.handler(({ context, input }) =>
  save(context.workspaceId, { ...input, changes: [{ feature: input.feature, enabled: input.enabled }] }),
);

export const changePolicy = ownerProcedure.features.changePolicy.handler(({ context, input }) =>
  save(context.workspaceId, { ...input, workspaceId: context.workspaceId }),
);

export const previewPolicyChanges = ownerProcedure.features.previewPolicyChanges.handler(({ context, input }) => ({
  affected: previewLocationFeatureChanges(context.workspaceFeatures, input.changes),
}));

export const updatePolicyBatch = ownerProcedure.features.updatePolicyBatch.handler(({ context, input }) =>
  save(context.workspaceId, input),
);
