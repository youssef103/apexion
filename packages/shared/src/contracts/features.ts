import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { LocationFeaturePolicyConflictError, ownerErrors } from "../errors";
import {
  saveWorkspaceFeaturesSchema,
  locationFeaturePolicySchema,
  updateLocationFeatureSchema,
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
    .errors({ ...ownerErrors, [LocationFeaturePolicyConflictError.code]: LocationFeaturePolicyConflictError })
    .meta(openapi({ method: "PUT", path: "/features/policy", summary: "Set one selected location feature preference", tags: ["Features"] }))
    .input(updateLocationFeatureSchema)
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
    .errors(ownerErrors)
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
    .errors(ownerErrors)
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
