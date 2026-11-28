import { error, oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import {
  createReportSchema,
  reportDataInputSchema,
  reportDataResultSchema,
  reportIdSchema,
  reportListInputSchema,
  reportListResultSchema,
  reportRecordSchema,
  updateReportSchema,
} from "../schemas/reports";

export const ReportNotFoundError = error("NOT_FOUND", {
  message: "That report doesn't exist.",
});

const errors = {
  ...ownerErrors,
  [ReportNotFoundError.code]: ReportNotFoundError,
};

/** Owner operations for saved reports in Reporting > Reports. */
export const reportsContract = {
  list: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/reports",
        summary: "List the workspace's saved reports",
        tags: ["Reports"],
      }),
    )
    .input(reportListInputSchema)
    .output(reportListResultSchema),
  get: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/reports/{reportId}",
        summary: "Get a saved report",
        tags: ["Reports"],
      }),
    )
    .input(reportIdSchema)
    .output(reportRecordSchema),
  create: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/reports",
        summary: "Create a saved report",
        tags: ["Reports"],
      }),
    )
    .input(createReportSchema)
    .output(reportRecordSchema),
  update: oc
    .errors(errors)
    .meta(
      openapi({
        method: "PUT",
        path: "/reports/{reportId}",
        summary: "Update a saved report",
        description:
          "Takes any subset of the report fields; unspecified fields keep their current state.",
        tags: ["Reports"],
      }),
    )
    .input(updateReportSchema)
    .output(reportRecordSchema),
  delete: oc
    .errors(errors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/reports/{reportId}",
        summary: "Delete a saved report",
        tags: ["Reports"],
      }),
    )
    .input(reportIdSchema)
    .output(z.object({ success: z.literal(true) })),
  duplicate: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/reports/{reportId}/duplicate",
        summary: "Duplicate a saved report",
        tags: ["Reports"],
      }),
    )
    .input(reportIdSchema)
    .output(reportRecordSchema),
  data: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/reports/data",
        summary: "Get workspace data for one report metric",
        description:
          "Data is read from the workspace's local tables; domains with no local data return an empty result.",
        tags: ["Reports"],
      }),
    )
    .input(reportDataInputSchema)
    .output(reportDataResultSchema),
};
