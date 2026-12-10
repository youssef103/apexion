import "server-only";
import * as crmDb from "@systemcraft/db";
import {
  CrmImportActiveError,
  CrmImportRunNotFoundError,
} from "@systemcraft/shared";
import { assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

/** The db layer's one-active-run guard surfaces as a friendly 409. */
function translateImport(error: unknown): unknown {
  if (error instanceof crmDb.ImportRunActiveError) {
    return new CrmImportActiveError();
  }
  return error;
}

export const listImportRuns = ownerProcedure.crm.listImportRuns.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "crmImports");
    return { importRuns: await crmDb.listImportRuns(context.workspaceId) };
  },
);

export const getImportRun = ownerProcedure.crm.getImportRun.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "crmImports");
    const run = await crmDb.getImportRun(context.workspaceId, input.id);
    if (!run) throw new CrmImportRunNotFoundError();
    return run;
  },
);

export const startImportRun = ownerProcedure.crm.startImportRun.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "crmImports");
    try {
      return await crmDb.createImportRun(context.workspaceId, {
        ...input,
        createdBy: context.membershipId,
      });
    } catch (error) {
      throw translateImport(error);
    }
  },
);

export const completeImportRun = ownerProcedure.crm.completeImportRun.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "crmImports");
    const status =
      input.status !== undefined && input.status !== "running"
        ? input.status
        : input.failedCount > 0
          ? "completed_with_errors"
          : "completed";
    const run = await crmDb.completeImportRun(context.workspaceId, input.id, {
      status,
      counts: {
        totalRows: input.totalRows,
        createdCount: input.createdCount,
        updatedCount: input.updatedCount,
        skippedCount: input.skippedCount,
        failedCount: input.failedCount,
      },
      errors: input.errors,
    });
    if (!run) throw new CrmImportRunNotFoundError();
    return run;
  },
);
