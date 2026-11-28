import * as z from "zod";

/** Matches the report name column's VarChar(200) bound. */
export const REPORT_NAME_MAX_LENGTH = 200;

const reportNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the report a name." })
  .max(REPORT_NAME_MAX_LENGTH, {
    error: `Keep the name under ${REPORT_NAME_MAX_LENGTH} characters.`,
  });

const reportFilterSchema = z.object({
  field: z.string(),
  operator: z.string(),
  value: z.string(),
});

/**
 * Stored JSON version. Optional so older saved values without the field still
 * parse; new writes set 1, giving later required-field changes a value to
 * transform instead of a parse failure that falls back to defaults.
 */
const storedVersionSchema = z.number().int().optional();

export const reportIdSchema = z.object({ reportId: z.string().uuid() });
export type ReportIdInput = z.infer<typeof reportIdSchema>;

export const dateRangeSchema = z.object({
  version: storedVersionSchema,
  preset: z.enum(["last7", "last30", "last90", "custom"]),
  from: z.string().optional(),
  to: z.string().optional(),
  comparison: z.enum(["none", "previousPeriod", "previousYear"]),
});
export type DateRangeConfig = z.infer<typeof dateRangeSchema>;

export const pagePropertiesSchema = z.object({
  version: storedVersionSchema,
  showTitle: z.boolean().default(true),
  showDate: z.boolean().default(true),
  showDivider: z.boolean().default(true),
  showCoverPage: z.boolean().default(true),
  color: z.string().default("#FFFFFFFF"),
  coverImageUrl: z.string().nullable().optional(),
});
export type PageProperties = z.infer<typeof pagePropertiesSchema>;

export const widgetSchema = z.object({
  id: z.string(),
  key: z.string(),
  title: z.string(),
  type: z.enum([
    "numeric",
    "bar",
    "line",
    "donut",
    "table",
    "text",
    "image",
    "funnel",
    "gauge",
  ]),
  config: z.record(z.string(), z.unknown()),
  filters: z.array(reportFilterSchema),
  theme: z.string(),
});
export type Widget = z.infer<typeof widgetSchema>;

export const reportPageSchema = z.object({
  version: storedVersionSchema,
  id: z.string(),
  name: z.string(),
  widgets: z.array(widgetSchema),
});
export type ReportPage = z.infer<typeof reportPageSchema>;

export const scheduleConfigSchema = z.object({
  version: storedVersionSchema,
  frequency: z.enum(["not_scheduled", "daily", "weekly", "monthly"]),
  recipients: z.array(z.email()),
  time: z.string().optional(),
  enabled: z.boolean().default(false),
});
export type ScheduleConfig = z.infer<typeof scheduleConfigSchema>;

export const permissionsConfigSchema = z.object({
  version: storedVersionSchema,
  visibility: z.enum(["private", "workspace"]),
  memberIds: z.array(z.string()),
});
export type PermissionsConfig = z.infer<typeof permissionsConfigSchema>;

/** Saved report output. Workspace identity never leaves the server. */
export const reportRecordSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  updatedAt: z.string(),
  dateRange: dateRangeSchema,
  pageProperties: pagePropertiesSchema,
  pages: z.array(reportPageSchema),
  schedule: scheduleConfigSchema,
  permissions: permissionsConfigSchema,
  summary: z.string().optional(),
});
export type ReportRecord = z.infer<typeof reportRecordSchema>;

export const createReportSchema = z.object({ name: reportNameSchema });
export type CreateReportInput = z.infer<typeof createReportSchema>;

export const updateReportSchema = z.object({
  reportId: z.string().uuid(),
  patch: z.object({
    name: reportNameSchema.optional(),
    dateRange: dateRangeSchema.optional(),
    pageProperties: pagePropertiesSchema.optional(),
    pages: z.array(reportPageSchema).optional(),
    schedule: scheduleConfigSchema.optional(),
    permissions: permissionsConfigSchema.optional(),
    summary: z.string().optional(),
  }),
});
export type UpdateReportInput = z.infer<typeof updateReportSchema>;

export const reportListInputSchema = z.object({
  search: z.string().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  sort: z
    .enum(["reportName", "frequency", "createdAt", "createdBy"])
    .optional(),
  direction: z.enum(["asc", "desc"]).optional(),
});
export type ReportListInput = z.infer<typeof reportListInputSchema>;

export const reportSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  frequency: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  /** Member name, resolved server-side from the same workspace. */
  createdByName: z.string(),
});
export type ReportSummary = z.infer<typeof reportSummarySchema>;

export const reportListResultSchema = z.object({
  reports: z.array(reportSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type ReportListResult = z.infer<typeof reportListResultSchema>;

export const reportDataInputSchema = z.object({
  metric: z.string().min(1),
  /** ISO yyyy-mm-dd; the handler falls back to the last 30 days if absent or invalid. */
  from: z.string().optional(),
  to: z.string().optional(),
  config: z.record(z.string(), z.unknown()),
});
export type ReportDataInput = z.infer<typeof reportDataInputSchema>;

export const reportDataResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("numeric"), value: z.number() }),
  z.object({
    kind: z.literal("series"),
    points: z.array(z.object({ label: z.string(), value: z.number() })),
  }),
  z.object({
    kind: z.literal("breakdown"),
    segments: z.array(
      z.object({
        label: z.string(),
        value: z.number(),
        color: z.string().optional(),
      }),
    ),
  }),
  z.object({
    kind: z.literal("rows"),
    columns: z.array(z.string()),
    rows: z.array(
      z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
    ),
  }),
]);
export type ReportDataResult = z.infer<typeof reportDataResultSchema>;
