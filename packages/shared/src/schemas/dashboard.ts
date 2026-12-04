import * as z from "zod";

export const dashboardWidgetIdSchema = z.enum([
  "summary",
  "pipeline",
  "performance",
  "breakdown",
]);

export const dashboardLayoutSchema = z.object({
  widgets: z
    .array(
      z.object({
        id: dashboardWidgetIdSchema,
        visible: z.boolean(),
        order: z.number().int().nonnegative(),
        span: z.union([z.literal(1), z.literal(2), z.literal(4)]).default(1),
      }),
    )
    .max(4)
    .refine(
      (widgets) =>
        new Set(widgets.map((widget) => widget.id)).size === widgets.length,
    ),
  note: z.string().max(2000),
});

export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const dashboardRangeSchema = z.enum(["7", "30", "90"]);
export const dashboardReportSchema = z.object({
  asOf: z.iso.datetime(),
  range: dashboardRangeSchema,
  layout: dashboardLayoutSchema,
  sections: z
    .array(
      z.object({
        id: dashboardWidgetIdSchema,
        title: z.string().max(200),
        rows: z
          .array(z.tuple([z.string().max(220), z.string().max(220)]))
          .max(16),
      }),
    )
    .max(4),
});
export type DashboardReport = z.infer<typeof dashboardReportSchema>;
export const dashboardReportTokenSchema = z.object({
  token: z.string().max(12000),
});
