import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { crmOpportunityAreaErrors } from "../errors.ts";
import {
  crmBulkJobDetailSchema,
  crmBulkJobListSchema,
  crmBulkJobQuerySchema,
  crmBulkJobSchema,
  crmForecastQuerySchema,
  crmForecastSchema,
  crmOpportunitySmartListListSchema,
  crmPipelineDeleteSchema,
  crmPipelineListSchema,
  crmPipelinePermissionListSchema,
  crmPipelineReorderSchema,
  crmPipelineSchema,
  crmRiskSettingsSchema,
  createCrmBulkJobSchema,
  saveCrmOpportunitySmartListSchema,
  saveCrmPipelinePermissionsSchema,
  saveCrmPipelineSchema,
} from "../schemas/crm-opportunities.ts";

const crmIdInput = z.object({ id: z.string().uuid() });

export const crmOpportunitiesContract = {
  listPipelines: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/pipelines",
        summary: "List the workspace's pipelines",
        tags: ["CRM"],
      }),
    )
    .output(crmPipelineListSchema),
  createPipeline: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/pipelines",
        summary: "Create a pipeline",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmPipelineSchema)
    .output(crmPipelineSchema),
  updatePipeline: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/pipelines/{id}",
        summary: "Edit a pipeline",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmPipelineSchema.shape))
    .output(crmPipelineSchema),
  deletePipeline: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/pipelines/{id}",
        summary: "Delete a pipeline",
        tags: ["CRM"],
      }),
    )
    .input(crmPipelineDeleteSchema)
    .output(z.object({ success: z.literal(true) })),
  reorderPipelines: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/pipelines/reorder",
        summary: "Reorder pipelines",
        tags: ["CRM"],
      }),
    )
    .input(crmPipelineReorderSchema)
    .output(crmPipelineListSchema),

  listOpportunitySmartLists: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/opportunity-smart-lists",
        summary: "List saved Opportunities views",
        tags: ["CRM"],
      }),
    )
    .output(crmOpportunitySmartListListSchema),
  createOpportunitySmartList: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/opportunity-smart-lists",
        summary: "Save an Opportunities view",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmOpportunitySmartListSchema)
    .output(crmOpportunitySmartListListSchema),
  updateOpportunitySmartList: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/opportunity-smart-lists/{id}",
        summary: "Edit a saved Opportunities view",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput.extend(saveCrmOpportunitySmartListSchema.shape))
    .output(crmOpportunitySmartListListSchema),
  deleteOpportunitySmartList: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/crm/opportunity-smart-lists/{id}",
        summary: "Delete a saved Opportunities view",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(z.object({ success: z.literal(true) })),

  listPipelinePermissions: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/pipeline-permissions",
        summary: "List pipeline permissions",
        tags: ["CRM"],
      }),
    )
    .output(crmPipelinePermissionListSchema),
  updatePipelinePermissions: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/pipeline-permissions",
        summary: "Set pipeline permissions",
        tags: ["CRM"],
      }),
    )
    .input(saveCrmPipelinePermissionsSchema)
    .output(crmPipelinePermissionListSchema),

  listBulkJobs: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/bulk-jobs",
        summary: "List bulk jobs",
        tags: ["CRM"],
      }),
    )
    .input(crmBulkJobQuerySchema)
    .output(crmBulkJobListSchema),
  getBulkJob: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/bulk-jobs/{id}",
        summary: "Read a bulk job",
        tags: ["CRM"],
      }),
    )
    .input(crmIdInput)
    .output(crmBulkJobDetailSchema),
  createBulkJob: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/crm/bulk-jobs",
        summary: "Queue a bulk opportunity operation",
        tags: ["CRM"],
      }),
    )
    .input(createCrmBulkJobSchema)
    .output(crmBulkJobSchema),

  getForecast: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/crm/forecast",
        summary: "Read the opportunity forecast",
        tags: ["CRM"],
      }),
    )
    .input(crmForecastQuerySchema)
    .output(crmForecastSchema),
  updateRiskSettings: oc
    .errors(crmOpportunityAreaErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/crm/forecast/risk",
        summary: "Update forecast risk thresholds",
        tags: ["CRM"],
      }),
    )
    .input(crmRiskSettingsSchema)
    .output(crmRiskSettingsSchema),
} as const;
