import * as z from "zod";
import {
  crmSmartListFilterSchema,
  crmSmartListSortSchema,
  crmListQuerySchema,
  CRM_PAGE_SIZE_DEFAULT,
} from "./crm-smart-lists.ts";
import { scheduleDateSchema } from "./appointments.ts";
import {
  CRM_OPPORTUNITY_STATUSES,
  crmOpportunitySchema,
  crmStageConfigSchema,
  saveCrmStageConfigSchema,
  crmOpportunityStatusSchema,
  saveCrmOpportunitySchema,
} from "./crm.ts";

export const CRM_PIPELINE_NAME_MAX_LENGTH = 120;
export const CRM_PIPELINE_DISPLAY_COLORS = ["none", "dot", "tint"] as const;
export const crmPipelineDisplayColorsSchema = z.enum(
  CRM_PIPELINE_DISPLAY_COLORS,
);

export const crmPipelineSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(CRM_PIPELINE_NAME_MAX_LENGTH),
  position: z.number().int().min(0),
  useOpportunityLevelProbability: z.boolean(),
  displayColors: crmPipelineDisplayColorsSchema,
  stages: z.array(crmStageConfigSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmPipeline = z.infer<typeof crmPipelineSchema>;

export const crmPipelineListSchema = z.object({
  pipelines: z.array(crmPipelineSchema),
});
export type CrmPipelineList = z.infer<typeof crmPipelineListSchema>;

export const saveCrmPipelineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the pipeline a name." })
    .max(CRM_PIPELINE_NAME_MAX_LENGTH),
  useOpportunityLevelProbability: z.boolean().default(false),
  displayColors: crmPipelineDisplayColorsSchema.default("none"),
  stages: z
    .array(saveCrmStageConfigSchema)
    .min(1, { error: "Add at least one stage." }),
});
export type SaveCrmPipelineInput = z.infer<typeof saveCrmPipelineSchema>;

export const crmPipelineReorderSchema = z.object({
  ids: z.array(z.string().uuid()),
});
export type CrmPipelineReorderInput = z.infer<typeof crmPipelineReorderSchema>;

export const crmPipelineDeleteSchema = z.object({
  id: z.string().uuid(),
  moveOpportunitiesToStageId: z.string().uuid().optional(),
});
export type CrmPipelineDeleteInput = z.infer<typeof crmPipelineDeleteSchema>;

// ---------------------------------------------------------------------------
// Full opportunity fields

export const CRM_OPPORTUNITY_SOURCE_MAX_LENGTH = 120;
export const CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH = 200;
export const CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX = 10;
export const CRM_OPPORTUNITY_FOLLOWERS_MAX = 20;

const uniqueIds = (values: readonly string[]) =>
  new Set(values).size === values.length;

export const crmOpportunityAssociationSchema = z.object({
  tagIds: z
    .array(z.string().uuid())
    .refine(uniqueIds, {
      error: "A tag can only be attached once.",
    })
    .default([]),
  contactIds: z
    .array(z.string().uuid())
    .max(CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX, {
      error: `Keep additional contacts under ${CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX}.`,
    })
    .refine(uniqueIds, { error: "A contact can only be attached once." })
    .default([]),
  followerIds: z
    .array(z.string().uuid())
    .max(CRM_OPPORTUNITY_FOLLOWERS_MAX, {
      error: `Keep followers under ${CRM_OPPORTUNITY_FOLLOWERS_MAX}.`,
    })
    .refine(uniqueIds, { error: "A member can only follow once." })
    .default([]),
  customValues: z
    .array(
      z.object({
        fieldId: z.string().uuid(),
        value: z.string().max(1000).nullable(),
      }),
    )
    .refine((values) => uniqueIds(values.map((value) => value.fieldId)), {
      error: "A custom field can only have one value.",
    })
    .default([]),
});
export type CrmOpportunityAssociation = z.infer<
  typeof crmOpportunityAssociationSchema
>;

export const crmOpportunityExtendedSchema =
  crmOpportunityAssociationSchema.extend({
    pipelineId: z.string().uuid().nullable(),
    primaryEmail: z.string().max(320).nullable(),
    primaryPhone: z.string().max(50).nullable(),
    businessName: z.string().max(160).nullable(),
    source: z.string().max(CRM_OPPORTUNITY_SOURCE_MAX_LENGTH).nullable(),
    lostReason: z
      .string()
      .max(CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH)
      .nullable(),
    probability: z.number().int().min(0).max(100).nullable(),
  });
export type CrmOpportunityExtended = z.infer<
  typeof crmOpportunityExtendedSchema
>;

export const saveCrmOpportunityExtendedSchema =
  crmOpportunityAssociationSchema.extend({
    pipelineId: z.string().uuid().optional(),
    primaryEmail: z.string().trim().max(320).nullish(),
    primaryPhone: z.string().trim().max(50).nullish(),
    businessName: z.string().trim().max(160).nullish(),
    source: z.string().trim().max(CRM_OPPORTUNITY_SOURCE_MAX_LENGTH).nullish(),
    lostReason: z
      .string()
      .trim()
      .max(CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH)
      .nullish(),
    probability: z.number().int().min(0).max(100).nullish(),
    stageId: z.string().uuid(),
    status: z.enum(CRM_OPPORTUNITY_STATUSES).default("open"),
  });
export type SaveCrmOpportunityExtendedInput = z.infer<
  typeof saveCrmOpportunityExtendedSchema
>;

/** The full write shape: core opportunity fields plus the GHL additions. */
export const saveFullCrmOpportunitySchema = saveCrmOpportunitySchema.extend(
  saveCrmOpportunityExtendedSchema.shape,
);
export type SaveFullCrmOpportunityInput = z.infer<
  typeof saveFullCrmOpportunitySchema
>;

export const crmOpportunityQuerySchema = crmListQuerySchema.extend({
  pipelineId: z.string().uuid().optional(),
  createdSince: z.iso.datetime().optional(),
});
export type CrmOpportunityQuery = z.infer<typeof crmOpportunityQuerySchema>;

export const MAX_DASHBOARD_RANGE_DAYS = 90;

export const crmDashboardOpportunityRangeSchema = z
  .object({ createdSince: z.iso.datetime(), createdBefore: z.iso.datetime() })
  .refine(({ createdSince, createdBefore }) => {
    const duration = Date.parse(createdBefore) - Date.parse(createdSince);
    return duration > 0 && duration <= MAX_DASHBOARD_RANGE_DAYS * 86_400_000;
  }, `Choose a range of up to ${MAX_DASHBOARD_RANGE_DAYS} days.`);

export const crmOpportunityListResultSchema = z.object({
  opportunities: z.array(crmOpportunitySchema),
  total: z.number().int(),
  pageCount: z.number().int().min(1),
});
export type CrmOpportunityListResult = z.infer<
  typeof crmOpportunityListResultSchema
>;

// ---------------------------------------------------------------------------
// Opportunity smart lists

export const CRM_OPPORTUNITY_SMART_LIST_VIEWS = ["list", "board"] as const;
export const crmOpportunitySmartListViewSchema = z.enum(
  CRM_OPPORTUNITY_SMART_LIST_VIEWS,
);
export type CrmOpportunitySmartListView = z.infer<
  typeof crmOpportunitySmartListViewSchema
>;

export const crmOpportunitySmartListSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  viewType: crmOpportunitySmartListViewSchema,
  filters: crmSmartListFilterSchema,
  sort: crmSmartListSortSchema.nullable(),
  columns: z.array(z.string()),
  pipelineIds: z.array(z.string().uuid()),
  isDefault: z.boolean(),
  sharedWithAll: z.boolean(),
  shares: z.array(
    z.object({ memberId: z.string().uuid(), access: z.enum(["view", "edit"]) }),
  ),
  position: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmOpportunitySmartList = z.infer<
  typeof crmOpportunitySmartListSchema
>;

export const saveCrmOpportunitySmartListSchema = z.object({
  name: z.string().trim().min(1).max(80),
  viewType: crmOpportunitySmartListViewSchema,
  filters: crmSmartListFilterSchema,
  sort: crmSmartListSortSchema.nullish(),
  columns: z.array(z.string()),
  pipelineIds: z.array(z.string().uuid()),
  isDefault: z.boolean().default(false),
  sharedWithAll: z.boolean().default(true),
  shares: z
    .array(
      z.object({
        memberId: z.string().uuid(),
        access: z.enum(["view", "edit"]),
      }),
    )
    .default([]),
});
export type SaveCrmOpportunitySmartListInput = z.infer<
  typeof saveCrmOpportunitySmartListSchema
>;

export const crmOpportunitySmartListListSchema = z.object({
  smartLists: z.array(crmOpportunitySmartListSchema),
});

// ---------------------------------------------------------------------------
// Permissions

export const CRM_ACCESS_LEVELS = ["view", "edit", "manage"] as const;
export const crmAccessLevelSchema = z.enum(CRM_ACCESS_LEVELS);
export const crmPipelinePermissionSchema = z.object({
  pipelineId: z.string().uuid(),
  memberId: z.string().uuid(),
  access: crmAccessLevelSchema,
});
export const crmPipelinePermissionListSchema = z.object({
  permissions: z.array(crmPipelinePermissionSchema),
});
export const saveCrmPipelinePermissionsSchema = z.object({
  pipelineId: z.string().uuid(),
  permissions: z.array(
    z.object({
      memberId: z.string().uuid(),
      access: crmAccessLevelSchema,
    }),
  ),
});

// ---------------------------------------------------------------------------
// Async bulk jobs

export const CRM_BULK_JOB_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;
export const crmBulkJobStatusSchema = z.enum(CRM_BULK_JOB_STATUSES);
export const CRM_BULK_JOB_ACTIONS = [
  "update_stage",
  "update_status",
  "update_owner",
  "delete",
  "add_tag",
  "remove_tag",
] as const;
export const crmBulkJobActionSchema = z.enum(CRM_BULK_JOB_ACTIONS);
export type CrmBulkJobAction = z.infer<typeof crmBulkJobActionSchema>;

export const crmBulkJobSchema = z.object({
  id: z.string().uuid(),
  action: crmBulkJobActionSchema,
  status: crmBulkJobStatusSchema,
  total: z.number().int(),
  processed: z.number().int(),
  succeeded: z.number().int(),
  failed: z.number().int(),
  error: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
});
export type CrmBulkJob = z.infer<typeof crmBulkJobSchema>;

export const crmBulkJobResultSchema = z.object({
  targetId: z.string().uuid(),
  success: z.boolean(),
  message: z.string().nullable(),
});
export const crmBulkJobDetailSchema = crmBulkJobSchema.extend({
  results: z.array(crmBulkJobResultSchema),
});
export type CrmBulkJobDetail = z.infer<typeof crmBulkJobDetailSchema>;

export const crmBulkJobListSchema = z.object({
  jobs: z.array(crmBulkJobSchema),
});

export const createCrmBulkJobSchema = z.object({
  action: crmBulkJobActionSchema,
  targetIds: z.array(z.string().uuid()).min(1),
  payload: z
    .object({
      stageId: z.string().uuid().optional(),
      status: z.enum(CRM_OPPORTUNITY_STATUSES).optional(),
      ownerId: z.string().uuid().nullable().optional(),
      tagId: z.string().uuid().optional(),
    })
    .default({}),
});
export type CreateCrmBulkJobInput = z.infer<typeof createCrmBulkJobSchema>;

export const crmBulkJobQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  status: crmBulkJobStatusSchema.optional(),
  action: crmBulkJobActionSchema.optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(CRM_PAGE_SIZE_DEFAULT),
});

// ---------------------------------------------------------------------------
// Forecast

export const crmForecastRiskBucketSchema = z.object({
  key: z.enum(["high", "medium", "low"]),
  label: z.string(),
  rule: z.string(),
  count: z.number().int(),
  amount: z.number(),
});
export const crmForecastDataQualitySchema = z.object({
  missingCloseDate: z.number().int(),
  missingValue: z.number().int(),
  overdue: z.number().int(),
});
export const crmForecastRowSchema = z.object({
  status: crmOpportunityStatusSchema,
  opportunities: z.number().int(),
  maxPotentialRevenue: z.number(),
  expectedRevenue: z.number(),
  wonRevenue: z.number(),
  totalPotential: z.number(),
});
export const crmForecastSchema = z.object({
  currency: z.string(),
  maxPotentialRevenue: z.number(),
  expectedRevenue: z.number(),
  wonRevenue: z.number(),
  openOpportunities: z.number().int(),
  atRisk: z.array(crmForecastRiskBucketSchema),
  dataQuality: crmForecastDataQualitySchema,
  rows: z.array(crmForecastRowSchema),
});
export type CrmForecast = z.infer<typeof crmForecastSchema>;

export const crmForecastQuerySchema = z.object({
  pipelineId: z.string().uuid().optional(),
  from: scheduleDateSchema.optional(),
  to: scheduleDateSchema.optional(),
});

export const crmRiskSettingsSchema = z.object({
  highSlips: z.number().int().min(1).default(2),
  highDays: z.number().int().min(1).default(14),
  mediumSlips: z.number().int().min(1).default(1),
  mediumDays: z.number().int().min(1).default(7),
});
export type CrmRiskSettings = z.infer<typeof crmRiskSettingsSchema>;
