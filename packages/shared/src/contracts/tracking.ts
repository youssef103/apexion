import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import {
  saveWorkspaceTrackingSchema,
  trackingEventSchema,
  workspaceTrackingSchema,
} from "../schemas/tracking";

export const trackingContract = {
  get: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/settings/external-tracking",
        summary: "Get external tracking settings and recent events",
        tags: ["External tracking"],
      }),
    )
    .output(
      z.object({
        settings: workspaceTrackingSchema,
        events: z.array(trackingEventSchema),
      }),
    ),
  update: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/settings/external-tracking",
        summary: "Update external tracking settings",
        tags: ["External tracking"],
      }),
    )
    .input(saveWorkspaceTrackingSchema)
    .output(workspaceTrackingSchema),
};
