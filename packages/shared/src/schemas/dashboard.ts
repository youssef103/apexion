import * as z from "zod";

export const DEFAULT_DASHBOARD_WIDGETS = [
  "summary",
  "pipeline",
  "performance",
  "breakdown",
] as const;
export const DASHBOARD_LIBRARY_WIDGETS = [
  "tasks",
  "appointments",
  "inbox",
] as const;
export const dashboardWidgetIdSchema = z.enum([
  ...DEFAULT_DASHBOARD_WIDGETS,
  ...DASHBOARD_LIBRARY_WIDGETS,
]);

export const dashboardWidgetSpanSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const dashboardLayoutSchema = z.object({
  widgets: z
    .array(
      z.object({
        id: dashboardWidgetIdSchema,
        visible: z.boolean(),
        order: z.number().int().nonnegative(),
        span: dashboardWidgetSpanSchema.default(1),
      }),
    )
    .max(dashboardWidgetIdSchema.options.length)
    .refine(
      (widgets) =>
        new Set(widgets.map((widget) => widget.id)).size === widgets.length,
    ),
  note: z.string().max(2000),
});

export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const MAX_PERSONAL_DASHBOARD_LAYOUTS = 12;
export const dashboardLayoutNameSchema = z.string().trim().min(1).max(64);
export const personalDashboardLayoutsSchema = z
  .object({
    revision: z.number().int().min(0).max(2_147_483_646),
    activeId: z.uuid().nullable(),
    layouts: z
      .array(
        z.object({
          id: z.uuid(),
          name: dashboardLayoutNameSchema,
          layout: dashboardLayoutSchema,
        }),
      )
      .max(MAX_PERSONAL_DASHBOARD_LAYOUTS),
  })
  .refine(
    ({ layouts, activeId }) =>
      new Set(layouts.map(({ id }) => id)).size === layouts.length &&
      new Set(layouts.map(({ name }) => name.toLowerCase())).size ===
        layouts.length &&
      (activeId === null || layouts.some(({ id }) => id === activeId)),
  );
export type PersonalDashboardLayouts = z.infer<
  typeof personalDashboardLayoutsSchema
>;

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
    .max(dashboardWidgetIdSchema.options.length),
});
export type DashboardReport = z.infer<typeof dashboardReportSchema>;
export const dashboardReportTokenSchema = z.object({
  token: z.string().max(12000),
});
