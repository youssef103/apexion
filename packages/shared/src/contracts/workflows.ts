import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { workflowFolderErrors, workflowOwnerErrors } from "../errors";
import {
  workflowStepTestRequestSchema,
  workflowStepTestResponseSchema,
} from "../functions";
import {
  aiWorkflowDraftResultSchema,
  aiWorkflowDraftSchema,
  aiWorkflowEditResultSchema,
  workflowTestEmailResultSchema,
  workflowTestEmailSchema,
  aiWorkflowEditSchema,
  createWorkflowFolderSchema,
  createWorkflowFromTemplateSchema,
  createWorkflowSchema,
  listEnrollmentsResultSchema,
  listEnrollmentsSchema,
  listExecutionLogsResultSchema,
  listExecutionLogsSchema,
  listWorkflowsResultSchema,
  listWorkflowsSchema,
  publishWorkflowSchema,
  testWorkflowResultSchema,
  testWorkflowSchema,
  updateWorkflowSchema,
  workflowDetailSchema,
  workflowFolderSchema,
  workflowGlobalSettingsSchema,
  workflowOverviewSchema,
  saveWorkflowGlobalSettingsSchema,
  workflowIdSchema,
  workflowSnapshotSchema,
  workflowVersionSchema,
  workflowRunStatusInputSchema,
  workflowRunStatusResultSchema,
  workflowStepStatsResultSchema,
} from "../schemas/workflows";

const tag = "Workflows";
export const WORKFLOW_APPOINTMENT_TRANSITION_PATH =
  "/workflows/appointment-transition";
export const workflowAppointmentTransitionResultSchema = z.object({
  status: z.enum(["pending", "confirmed", "cancelled"]),
  remoteEventRemoved: z.boolean().nullable(),
});

/** Owner procedures for the Workflow Automation area. */
export const workflowsContract = {
  workflows: {
    transitionAppointment: oc
      .meta(
        openapi({
          method: "POST",
          path: WORKFLOW_APPOINTMENT_TRANSITION_PATH,
          summary: "Apply a signed workflow appointment transition",
          tags: [tag],
        }),
      )
      .input(
        z.object({
          capability: z.string().max(256),
          legacyToken: z.string().max(512).optional(),
        }),
      )
      .output(workflowAppointmentTransitionResultSchema),
    presence: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{workflowId}/presence",
          summary: "Announce workflow editing presence",
          tags: [tag],
        }),
      )
      .input(
        z.object({
          workflowId: z.string().uuid(),
          focused: z
            .object({ nodeId: z.string(), kind: z.string(), name: z.string() })
            .nullable()
            .optional(),
        }),
      )
      .output(z.object({ ok: z.literal(true) })),
    presenceLeft: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{workflowId}/presence/left",
          summary: "Clear workflow editing presence",
          tags: [tag],
        }),
      )
      .input(z.object({ workflowId: z.string().uuid() }))
      .output(z.object({ ok: z.literal(true) })),
    globalSettingsGet: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/global-settings",
          summary: "Get global workflow settings",
          tags: [tag],
        }),
      )
      .output(workflowGlobalSettingsSchema),
    globalSettingsUpdate: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/workflows/global-settings",
          summary: "Save global workflow settings",
          tags: [tag],
        }),
      )
      .input(saveWorkflowGlobalSettingsSchema)
      .output(workflowGlobalSettingsSchema),
    overview: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/overview",
          summary: "Workflow overview metrics",
          tags: [tag],
        }),
      )
      .output(workflowOverviewSchema),
    list: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows",
          summary: "List workflows",
          tags: [tag],
        }),
      )
      .input(listWorkflowsSchema)
      .output(listWorkflowsResultSchema),
    get: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{id}",
          summary: "Get one workflow",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(workflowDetailSchema),
    create: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows",
          summary: "Create a workflow",
          tags: [tag],
        }),
      )
      .input(createWorkflowSchema)
      .output(workflowDetailSchema),
    update: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/workflows/{id}",
          summary: "Save a workflow document",
          tags: [tag],
        }),
      )
      .input(updateWorkflowSchema)
      .output(workflowDetailSchema),
    remove: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/workflows/{id}",
          summary: "Move a workflow to trash",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(z.object({ ok: z.literal(true) })),
    publish: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/publish",
          summary: "Publish an immutable snapshot",
          tags: [tag],
        }),
      )
      .input(publishWorkflowSchema)
      .output(workflowDetailSchema),
    unpublish: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/unpublish",
          summary: "Move a published workflow back to draft",
          tags: [tag],
        }),
      )
      .input(publishWorkflowSchema)
      .output(workflowDetailSchema),
    approve: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/approve",
          summary: "Approve a workflow for publishing",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(workflowDetailSchema),
    submitForReview: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/submit-for-review",
          summary: "Send a draft workflow for approval",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(workflowDetailSchema),
    restoreFromTrash: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/restore-from-trash",
          summary: "Restore a workflow from trash",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(workflowDetailSchema),
    versions: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{id}/versions",
          summary: "List published snapshots",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(z.array(workflowSnapshotSchema)),
    history: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{id}/history",
          summary: "List saved versions",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(z.array(workflowVersionSchema)),
    restore: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/{id}/restore",
          summary: "Restore a saved version (revision-guarded)",
          tags: [tag],
        }),
      )
      .input(
        z.object({
          id: z.string().uuid(),
          versionId: z.string().uuid(),
          expectedVersion: z.number().int().min(0),
        }),
      )
      .output(workflowDetailSchema),
    listFolders: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/folders",
          summary: "List workflow folders",
          tags: [tag],
        }),
      )
      .output(z.array(workflowFolderSchema)),
    createFolder: oc
      .errors(workflowFolderErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/folders",
          summary: "Create a workflow folder",
          tags: [tag],
        }),
      )
      .input(createWorkflowFolderSchema)
      .output(workflowFolderSchema),
    deleteFolder: oc
      .errors(workflowFolderErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/workflows/folders/{id}",
          summary: "Delete an empty folder",
          tags: [tag],
        }),
      )
      .input(workflowIdSchema)
      .output(z.object({ ok: z.literal(true) })),
    templates: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/templates",
          summary: "List built-in workflow templates",
          tags: [tag],
        }),
      )
      .output(
        z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            description: z.string(),
          }),
        ),
      ),
    createFromTemplate: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/templates",
          summary: "Create a workflow from a template",
          tags: [tag],
        }),
      )
      .input(createWorkflowFromTemplateSchema)
      .output(workflowDetailSchema),
    aiDraft: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/ai-draft",
          summary: "Draft a workflow from a prompt using the AI gateway",
          tags: [tag],
        }),
      )
      .input(aiWorkflowDraftSchema)
      .output(aiWorkflowDraftResultSchema),
    aiEdit: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/ai-edit",
          summary:
            "Propose an edit to a linear workflow from a prompt; nothing is saved",
          tags: [tag],
        }),
      )
      .input(aiWorkflowEditSchema)
      .output(aiWorkflowEditResultSchema),
    sendTestEmail: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/send-test-email",
          summary:
            "Send a Send email step to the signed-in user, with sample merge data",
          tags: [tag],
        }),
      )
      .input(workflowTestEmailSchema)
      .output(workflowTestEmailResultSchema),
    test: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/test",
          summary: "Simulate a workflow with fake contact data",
          tags: [tag],
        }),
      )
      .input(testWorkflowSchema)
      .output(testWorkflowResultSchema),
    testStep: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/test-step",
          summary: "Test one REST workflow step",
          tags: [tag],
        }),
      )
      .input(workflowStepTestRequestSchema.omit({ workspaceId: true }))
      .output(workflowStepTestResponseSchema),
    runFailure: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/runs/{runId}/failure",
          summary: "The failure details of a run: its error message and stack",
          tags: [tag],
        }),
      )
      .input(z.object({ runId: z.string().uuid() }))
      .output(
        z
          .object({
            message: z.string(),
            attempts: z.number().int().nonnegative(),
            failedAt: z.string(),
          })
          .nullable(),
      ),
    retryRun: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/runs/{runId}/retry",
          summary: "Retry a failed run from the step that failed",
          tags: [tag],
        }),
      )
      .input(z.object({ runId: z.string().uuid() }))
      .output(z.object({ ok: z.boolean() })),
    stopRun: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workflows/runs/{runId}/stop",
          summary: "Stop an active run and its enrollment",
          tags: [tag],
        }),
      )
      .input(z.object({ runId: z.string().uuid() }))
      .output(z.object({ ok: z.boolean() })),
    runStatus: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{workflowId}/run-status",
          summary: "Get bounded live run status",
          tags: [tag],
        }),
      )
      .input(workflowRunStatusInputSchema)
      .output(workflowRunStatusResultSchema),
    stepStats: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{workflowId}/step-stats",
          summary: "Get per-step run counts for the last 7 days",
          tags: [tag],
        }),
      )
      .input(workflowRunStatusInputSchema)
      .output(workflowStepStatsResultSchema),
    enrollments: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{workflowId}/enrollments",
          summary: "List enrollment history",
          tags: [tag],
        }),
      )
      .input(listEnrollmentsSchema)
      .output(listEnrollmentsResultSchema),
    logs: oc
      .errors(workflowOwnerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workflows/{workflowId}/logs",
          summary: "List execution logs",
          tags: [tag],
        }),
      )
      .input(listExecutionLogsSchema)
      .output(listExecutionLogsResultSchema),
  },
};
