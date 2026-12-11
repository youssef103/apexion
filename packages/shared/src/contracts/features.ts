import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { LocationFeatureNotConfiguredError, LocationFeaturePolicyConflictError, ownerErrors } from "../errors";
import {
  saveWorkspaceFeaturesSchema,
  locationFeaturePolicySchema,
  updateLocationFeatureSchema,
  updateLocationFeaturesSchema,
  changeLocationFeaturesSchema,
  previewLocationFeaturesSchema,
  locationFeaturePreviewSchema,
  workspaceFeaturesSchema,
} from "../schemas/features";
import { marketingSocialPlatformSchema } from "../schemas/marketing";

/**
 * Owner (dashboard) operations for the workspace's feature flags. Workspace
 * identity comes from the `ownerProcedure` context; never from these inputs.
 *
 * `FeatureDisabledError` isn't raised by these procedures; the feature
 * procedures (conversations, knowledge, CRM, appointments, agent) raise it
 * when their feature is switched off.
 */
export const featuresContract = {
  getPolicy: oc
    .errors(ownerErrors)
    .meta(openapi({ method: "GET", path: "/features/policy", summary: "Get the selected location's feature controls", tags: ["Features"] }))
    .output(locationFeaturePolicySchema),
  updatePolicy: oc
    .errors({ ...ownerErrors, [LocationFeaturePolicyConflictError.code]: LocationFeaturePolicyConflictError, [LocationFeatureNotConfiguredError.code]: LocationFeatureNotConfiguredError })
    .meta(openapi({ method: "PUT", path: "/features/policy", summary: "Set one selected location feature preference", tags: ["Features"] }))
    .input(updateLocationFeatureSchema)
    .output(locationFeaturePolicySchema),
  updatePolicyBatch: oc
    .errors({ ...ownerErrors, [LocationFeaturePolicyConflictError.code]: LocationFeaturePolicyConflictError, [LocationFeatureNotConfiguredError.code]: LocationFeatureNotConfiguredError })
    .meta(openapi({ method: "PUT", path: "/features/policy/batch", summary: "Set several selected location feature preferences at once", tags: ["Features"] }))
    .input(updateLocationFeaturesSchema)
    .output(locationFeaturePolicySchema),
  previewPolicyChanges: oc
    .errors(ownerErrors)
    .meta(openapi({ method: "POST", path: "/features/policy/preview", summary: "List the features that would stop working if these feature changes were saved", tags: ["Features"] }))
    .input(previewLocationFeaturesSchema)
    .output(locationFeaturePreviewSchema),
  changePolicy: oc
    .errors({ ...ownerErrors, [LocationFeaturePolicyConflictError.code]: LocationFeaturePolicyConflictError, [LocationFeatureNotConfiguredError.code]: LocationFeatureNotConfiguredError })
    .meta(openapi({ method: "PUT", path: "/features/policy/changes", summary: "Turn features, sub-features and integrations on or off; pass the revision from getPolicy and preview first, since dependent features stop too", tags: ["Features"] }))
    .input(changeLocationFeaturesSchema)
    .output(locationFeaturePolicySchema),
  get: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/features",
        summary: "Get the workspace's feature flags",
        tags: ["Features"],
      }),
    )
    .output(workspaceFeaturesSchema),
  update: oc
    .errors({ ...ownerErrors, [LocationFeatureNotConfiguredError.code]: LocationFeatureNotConfiguredError })
    .meta(
      openapi({
        method: "PUT",
        path: "/features",
        summary: "Update the workspace's feature flags",
        description:
          "Takes any subset of the flags; unspecified flags keep their current state.",
        tags: ["Features"],
      }),
    )
    .input(saveWorkspaceFeaturesSchema)
    .output(workspaceFeaturesSchema),
  updateSocialIntegration: oc
    .errors({ ...ownerErrors, [LocationFeatureNotConfiguredError.code]: LocationFeatureNotConfiguredError })
    .meta(
      openapi({
        method: "PUT",
        path: "/features/social-integrations/{platform}",
        summary: "Enable or disable a workspace Social Planner integration",
        tags: ["Features"],
      }),
    )
    .input(z.object({ platform: marketingSocialPlatformSchema, enabled: z.boolean() }))
    .output(workspaceFeaturesSchema),
};
