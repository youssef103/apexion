import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import { workspaceFeaturesSchema } from "../schemas/features";
import { workspaceProfileSchema } from "../schemas/workspace";

/** The small, read-only surface available to private integration tokens. */
export const externalApiContract = {
  profile: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/external/profile",
        summary: "Get the workspace's business profile",
        tags: ["External API"],
      }),
    )
    .output(workspaceProfileSchema),
  features: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/external/features",
        summary: "Get the workspace's feature flags",
        tags: ["External API"],
      }),
    )
    .output(workspaceFeaturesSchema),
};
