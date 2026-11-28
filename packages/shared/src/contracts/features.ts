import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import {
  saveWorkspaceFeaturesSchema,
  workspaceFeaturesSchema,
} from "../schemas/features";

/**
 * Owner (dashboard) operations for the workspace's feature flags. Workspace
 * identity comes from the `ownerProcedure` context; never from these inputs.
 *
 * `FeatureDisabledError` isn't raised by these procedures; the feature
 * procedures (conversations, knowledge, CRM, appointments, agent) raise it
 * when their feature is switched off.
 */
export const featuresContract = {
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
};
