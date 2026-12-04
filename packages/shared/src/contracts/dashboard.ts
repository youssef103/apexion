import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import { z } from "zod";
import {
  dashboardLayoutSchema,
  dashboardRangeSchema,
  dashboardReportSchema,
  dashboardReportTokenSchema,
  personalDashboardLayoutsSchema,
} from "../schemas/dashboard";

export const dashboardContract = {
  getLayout: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/dashboard/layout",
        summary: "Get the dashboard layout",
        tags: ["Dashboard"],
      }),
    )
    .output(dashboardLayoutSchema),
  updateLayout: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/dashboard/layout",
        summary: "Update the dashboard layout",
        tags: ["Dashboard"],
      }),
    )
    .input(dashboardLayoutSchema)
    .output(dashboardLayoutSchema),
  getPersonalLayouts: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/dashboard/personal-layouts",
        summary: "Get your saved dashboard layouts",
        tags: ["Dashboard"],
      }),
    )
    .output(personalDashboardLayoutsSchema.nullable()),
  updatePersonalLayouts: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/dashboard/personal-layouts",
        summary: "Save your dashboard layouts",
        tags: ["Dashboard"],
      }),
    )
    .input(personalDashboardLayoutsSchema)
    .output(personalDashboardLayoutsSchema.nullable()),
  getWidgetActivity: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/dashboard/widget-activity",
        summary: "Get dashboard activity counts",
        tags: ["Dashboard"],
      }),
    )
    .input(z.object({ appointments: z.boolean(), inbox: z.boolean() }))
    .output(
      z.object({
        appointments: z
          .object({ nextDay: z.number().int(), nextWeek: z.number().int() })
          .nullable(),
        inbox: z
          .object({
            waiting: z.number().int(),
            human: z.number().int(),
            ai: z.number().int(),
          })
          .nullable(),
      }),
    ),
  createReport: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/dashboard/report",
        summary: "Create a dashboard report snapshot",
        tags: ["Dashboard"],
      }),
    )
    .input(dashboardReportSchema)
    .output(dashboardReportTokenSchema),
  getReport: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/dashboard/report/read",
        summary: "Read a dashboard report snapshot",
        tags: ["Dashboard"],
      }),
    )
    .input(dashboardReportTokenSchema)
    .output(dashboardReportSchema.nullable()),
  getAdMetrics: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/dashboard/ad-metrics",
        summary: "Get connected ad metrics",
        tags: ["Dashboard"],
      }),
    )
    .input(z.object({ range: dashboardRangeSchema }))
    .output(
      z.discriminatedUnion("status", [
        z.object({ status: z.literal("disconnected") }),
        z.object({ status: z.literal("error") }),
        z.object({
          status: z.literal("connected"),
          impressions: z.number(),
          clicks: z.number(),
        }),
      ]),
    ),
};
