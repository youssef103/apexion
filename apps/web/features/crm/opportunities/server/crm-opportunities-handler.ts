import "server-only";
import { after } from "next/server";
import * as crmDb from "@systemcraft/db";
import {
  CrmBulkJobNotFoundError,
  CrmOpportunityNotFoundError,
  CrmOpportunitySmartListNotFoundError,
  CrmPipelineInUseError,
  CrmPipelineNotFoundError,
  CrmStageInUseError,
  saveCrmPipelineSchema,
} from "@systemcraft/shared";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { requestBulkJob } from "@/lib/functions/client";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { translateRelated } from "@/features/crm/shared/server";
import type * as z from "zod";

const BULK_TARGET_MISSING = "An opportunity isn't in this workspace.";

function translateOpportunityError(error: unknown): unknown {
  const translated = translateRelated(error);
  if (translated !== error) return translated;
  if (error instanceof crmDb.PipelineNotFoundError) {
    return new CrmPipelineNotFoundError();
  }
  if (error instanceof crmDb.PipelineInUseError) {
    return new CrmPipelineInUseError({
      data: { opportunityCount: error.opportunityCount },
    });
  }
  if (error instanceof Error && error.message === BULK_TARGET_MISSING) {
    return new CrmOpportunityNotFoundError();
  }
  if (error instanceof crmDb.StageInUseForPipelineError) {
    return new CrmStageInUseError({
      data: { opportunityCount: error.opportunityCount },
    });
  }
  return error;
}

export const listPipelines = ownerProcedure.crm.listPipelines.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return { pipelines: await crmDb.listPipelines(context.workspaceId) };
  },
);

function normalizePipelineSave(input: z.infer<typeof saveCrmPipelineSchema>) {
  return {
    ...input,
    stages: input.stages.map((stage) => ({
      ...stage,
      probability: stage.probability ?? 0,
      showInFunnelChart: stage.showInFunnelChart ?? true,
      showInStageDistribution: stage.showInStageDistribution ?? true,
    })),
  };
}

export const createPipeline = ownerProcedure.crm.createPipeline.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    try {
      return await crmDb.createPipeline(
        context.workspaceId,
        normalizePipelineSave(input),
      );
    } catch (error) {
      throw translateOpportunityError(error);
    }
  },
);

export const updatePipeline = ownerProcedure.crm.updatePipeline.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    const { id, ...update } = input;
    try {
      const pipeline = await crmDb.updatePipeline(
        context.workspaceId,
        id,
        normalizePipelineSave(update),
      );
      if (!pipeline) throw new CrmPipelineNotFoundError();
      return pipeline;
    } catch (error) {
      throw translateOpportunityError(error);
    }
  },
);

export const deletePipeline = ownerProcedure.crm.deletePipeline.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    try {
      await crmDb.deletePipeline(
        context.workspaceId,
        input.id,
        input.moveOpportunitiesToStageId,
      );
    } catch (error) {
      throw translateOpportunityError(error);
    }
    return { success: true as const };
  },
);

export const reorderPipelines = ownerProcedure.crm.reorderPipelines.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    try {
      return {
        pipelines: await crmDb.reorderPipelines(context.workspaceId, input.ids),
      };
    } catch (error) {
      throw translateOpportunityError(error);
    }
  },
);

export const listOpportunitySmartLists =
  ownerProcedure.crm.listOpportunitySmartLists.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return {
      smartLists: await crmDb.listOpportunitySmartLists(context.workspaceId),
    };
  });

export const createOpportunitySmartList =
  ownerProcedure.crm.createOpportunitySmartList.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "pipeline");
      try {
        await crmDb.createOpportunitySmartList(context.workspaceId, input);
        return {
          smartLists: await crmDb.listOpportunitySmartLists(
            context.workspaceId,
          ),
        };
      } catch (error) {
        throw translateOpportunityError(error);
      }
    },
  );

export const updateOpportunitySmartList =
  ownerProcedure.crm.updateOpportunitySmartList.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "pipeline");
      const { id, ...update } = input;
      try {
        const list = await crmDb.updateOpportunitySmartList(
          context.workspaceId,
          id,
          update,
        );
        if (!list) throw new CrmOpportunitySmartListNotFoundError();
        return {
          smartLists: await crmDb.listOpportunitySmartLists(
            context.workspaceId,
          ),
        };
      } catch (error) {
        throw translateOpportunityError(error);
      }
    },
  );

export const deleteOpportunitySmartList =
  ownerProcedure.crm.deleteOpportunitySmartList.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "pipeline");
      await crmDb.deleteOpportunitySmartList(context.workspaceId, input.id);
      return { success: true as const };
    },
  );

export const listPipelinePermissions =
  ownerProcedure.crm.listPipelinePermissions.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return {
      permissions: await crmDb.listPipelinePermissions(context.workspaceId),
    };
  });

export const updatePipelinePermissions =
  ownerProcedure.crm.updatePipelinePermissions.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "pipeline");
      try {
        return {
          permissions: await crmDb.updatePipelinePermissions(
            context.workspaceId,
            input,
          ),
        };
      } catch (error) {
        throw translateOpportunityError(error);
      }
    },
  );

export const listBulkJobs = ownerProcedure.crm.listBulkJobs.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return crmDb.listBulkJobs(context.workspaceId, input);
  },
);

export const getBulkJob = ownerProcedure.crm.getBulkJob.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    const job = await crmDb.getBulkJob(context.workspaceId, input.id);
    if (!job) throw new CrmBulkJobNotFoundError();
    return job;
  },
);

export const createBulkJob = ownerProcedure.crm.createBulkJob.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    let job: crmDb.CrmBulkJobRecord;
    try {
      job = await crmDb.createBulkJob(
        context.workspaceId,
        input,
        context.membershipId,
      );
    } catch (error) {
      throw translateOpportunityError(error);
    }
    after(async () => {
      await Promise.all([
        publishWorkspaceEvent(context.workspaceId, {
          type: "job.updated",
          job: {
            id: job.id,
            action: job.action,
            status: job.status,
            total: job.total,
            processed: job.processed,
            succeeded: job.succeeded,
            failed: job.failed,
            error: job.error,
            createdAt: job.createdAt,
            startedAt: job.startedAt,
            completedAt: job.completedAt,
          },
        }),
        requestBulkJob(context.workspaceId, job.id),
      ]);
    });
    return job;
  },
);

export const getForecast = ownerProcedure.crm.getForecast.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return crmDb.getForecast(context.workspaceId, input);
  },
);

export const updateRiskSettings = ownerProcedure.crm.updateRiskSettings.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    return crmDb.updateRiskSettings(context.workspaceId, {
      highSlips: input.highSlips,
      highDays: input.highDays,
      mediumSlips: input.mediumSlips,
      mediumDays: input.mediumDays,
    });
  },
);
