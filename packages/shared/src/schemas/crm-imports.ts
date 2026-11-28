import * as z from "zod";

// ---------------------------------------------------------------------------
// Import runs

export const CRM_IMPORT_FILE_NAME_MAX_LENGTH = 255;
export const CRM_IMPORT_ERRORS_MAX = 100;

export const CRM_IMPORT_OBJECTS = [
  "contact",
  "company",
  "opportunity",
] as const;
export const crmImportObjectSchema = z.enum(CRM_IMPORT_OBJECTS);
export type CrmImportObject = z.infer<typeof crmImportObjectSchema>;

export const CRM_IMPORT_MODES = ["create", "create_update", "update"] as const;
export const crmImportModeSchema = z.enum(CRM_IMPORT_MODES);
export type CrmImportMode = z.infer<typeof crmImportModeSchema>;

export const CRM_IMPORT_STATUSES = [
  "running",
  "completed",
  "completed_with_errors",
  "failed",
] as const;
export const crmImportStatusSchema = z.enum(CRM_IMPORT_STATUSES);
export type CrmImportStatus = z.infer<typeof crmImportStatusSchema>;

/** One failed row; `row` is the 1-based spreadsheet row number. */
export const crmImportErrorSchema = z.object({
  row: z.number().int().min(1, { error: "Rows start at 1." }),
  message: z.string(),
});
export type CrmImportError = z.infer<typeof crmImportErrorSchema>;

export const crmImportRunSchema = z.object({
  id: z.string().uuid(),
  object: crmImportObjectSchema,
  mode: crmImportModeSchema,
  status: crmImportStatusSchema,
  fileName: z
    .string()
    .trim()
    .min(1, { error: "Name the import file." })
    .max(CRM_IMPORT_FILE_NAME_MAX_LENGTH, {
      error: `Keep the file name under ${CRM_IMPORT_FILE_NAME_MAX_LENGTH} characters.`,
    }),
  totalRows: z.number().int().min(0),
  createdCount: z.number().int().min(0),
  updatedCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  failedCount: z.number().int().min(0),
  errors: z.array(crmImportErrorSchema).max(CRM_IMPORT_ERRORS_MAX, {
    error: `Keep the error list under ${CRM_IMPORT_ERRORS_MAX} entries.`,
  }),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  /** Snapshot of the starting member's name. */
  createdByName: z.string().nullable(),
});
export type CrmImportRun = z.infer<typeof crmImportRunSchema>;

/** Starts a run; the file's rows are processed by the Lead's execution wiring. */
export const startCrmImportRunSchema = z.object({
  object: crmImportObjectSchema,
  mode: crmImportModeSchema,
  fileName: z
    .string()
    .trim()
    .min(1, { error: "Name the import file." })
    .max(CRM_IMPORT_FILE_NAME_MAX_LENGTH, {
      error: `Keep the file name under ${CRM_IMPORT_FILE_NAME_MAX_LENGTH} characters.`,
    }),
});
export type StartCrmImportRunInput = z.infer<typeof startCrmImportRunSchema>;

/**
 * The internal completion report. `status` may be omitted; the handler then
 * derives it from the counts (failed rows make it completed_with_errors).
 */
export const completeCrmImportRunSchema = z.object({
  id: z.string().uuid(),
  status: crmImportStatusSchema.optional(),
  totalRows: z.number().int().min(0),
  createdCount: z.number().int().min(0),
  updatedCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  failedCount: z.number().int().min(0),
  errors: z.array(crmImportErrorSchema).max(CRM_IMPORT_ERRORS_MAX, {
    error: `Keep the error list under ${CRM_IMPORT_ERRORS_MAX} entries.`,
  }),
});
export type CompleteCrmImportRunInput = z.infer<
  typeof completeCrmImportRunSchema
>;
