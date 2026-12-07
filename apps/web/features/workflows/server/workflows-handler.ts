import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  createWorkflow,
  createWorkflowFolder,
  isUniqueViolation,
  approveWorkflow,
  deleteWorkflowFolder,
  getWorkflow,
  getWorkflowGlobalSettings,
  getWorkflowRunStatus,
  updateWorkflowGlobalSettings,
  listEnrollments,
  listLogs,
  countWorkflowLogs,
  listWorkflowFolders,
  listWorkflows,
  listSnapshots,
  listWorkflowVersions,
  recordWorkflowVersion,
  publishWorkflow,
  unpublishWorkflow,
  restoreWorkflow,
  trashWorkflow,
  retryFailedWorkflowRun,
  stopWorkflowRun,
  submitWorkflowForReview,
  getWorkflowRunFailure,
  updateWorkflow,
} from "@systemcraft/db";
import {
  AGENT_MODELS,
  emptyWorkflowDocument,
  simulate,
  validateWorkflowGraph,
  WORKFLOW_ACTIONS,
  WORKFLOW_KINDS,
  WORKFLOW_TEMPLATES,
  WorkflowFolderInUseError,
  WorkflowFolderNotFoundError,
  WorkflowGraphInvalidError,
  WorkflowNeedsReviewError,
  WorkflowNotFoundError,
  WorkflowVersionConflictError,
  ForbiddenError,
  UnauthorizedError,
  workflowDocumentSchema,
  workflowStepTestResponseSchema,
  type WorkflowDocument,
} from "@systemcraft/shared";
import { generateText, Output } from "ai";
import { z } from "zod";
import { languageModel, reasoningOptions } from "@/lib/agent/models";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { transitionWorkflowAppointment } from "@/features/appointments/server";
import {
  canManageWorkflow,
  canPublishWorkflow,
  workflowReviewPolicy,
} from "@/features/workflows/lib/review-policy";
import {
  requestWorkflow,
  requestWorkflowStepTest,
} from "@/lib/functions/client";
import { after } from "next/server";
import { base, ownerProcedure } from "@/lib/orpc/procedures";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { env } from "@/platform/config/env";

const transitionClaims = z.tuple([
  z.uuid(),
  z.uuid(),
  z.enum(["confirmed", "cancelled"]),
  z.string().regex(/^\d{13}$/),
]);

export const transitionAppointment =
  base.workflows.transitionAppointment.handler(async ({ input }) => {
    const secret = env.FUNCTIONS_SECRET;
    const [workspace, appointment, status, expires, signature, extra] =
      input.capability.split(".");
    const parsed = transitionClaims.safeParse([
      workspace,
      appointment,
      status,
      expires,
    ]);
    if (
      !secret ||
      !parsed.success ||
      extra !== undefined ||
      !signature ||
      !/^[a-f0-9]{64}$/.test(signature)
    ) {
      throw new UnauthorizedError();
    }
    const [workspaceId, appointmentId, target, expiry] = parsed.data;
    const remaining = Number(expiry) - Date.now();
    const expected = createHmac("sha256", secret)
      .update(`workflow-appointment:${parsed.data.join(".")}`)
      .digest();
    if (
      remaining <= 0 ||
      remaining > 60_000 ||
      !timingSafeEqual(expected, Buffer.from(signature, "hex"))
    ) {
      throw new UnauthorizedError();
    }
    return transitionWorkflowAppointment(
      workspaceId,
      appointmentId,
      target,
      input.legacyToken,
    );
  });

function requireDocument(record: { document: unknown }): WorkflowDocument {
  const parsed = workflowDocumentSchema.safeParse(record.document);
  if (!parsed.success)
    throw new Error("A stored workflow document failed validation.");
  return parsed.data;
}

function summary(record: NonNullable<Awaited<ReturnType<typeof getWorkflow>>>) {
  const document = requireDocument(record);
  return {
    id: record.id,
    name: record.name,
    status: record.status,
    needsReview: record.needsReview,
    deletedAt: record.deletedAt,
    createdByUserId: record.createdByUserId,
    version: record.version,
    publishedVersion: record.publishedVersion,
    folderId: record.folderId,
    nodeCount: document.nodes.length,
    totalEnrolled: 0,
    activeEnrolled: 0,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastUpdated: record.updatedAt,
  };
}

function detail(record: NonNullable<Awaited<ReturnType<typeof getWorkflow>>>) {
  const secret = env.VISITOR_TOKEN_SECRET ?? "";
  const sig = secret
    ? createHmac("sha256", secret).update(record.id).digest("hex")
    : "";
  return {
    ...summary(record),
    revision: record.revision,
    webhookUrl: `/api/workflows/webhook/${record.id}?sig=${sig}`,
    document: requireDocument(record),
  };
}

async function loadOwned(workspaceId: string, id: string) {
  const record = await getWorkflow(workspaceId, id);
  if (!record) throw new WorkflowNotFoundError();
  return record;
}

function assertGraphValid(document: WorkflowDocument): void {
  const issues = validateWorkflowGraph(document);
  // An empty draft is allowed to be saved; a graph with steps must be coherent.
  if (document.nodes.length > 0 && issues.length > 0) {
    throw new WorkflowGraphInvalidError({ data: { issues } });
  }
}

export const presence = ownerProcedure.workflows.presence.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const record = await getWorkflow(context.workspaceId, input.workflowId);
    if (!record) throw new WorkflowNotFoundError();
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.presence",
      workflowId: input.workflowId,
      member: { id: context.member.id, name: context.member.name },
      focused: input.focused ?? null,
      at: new Date().toISOString(),
    });
    return { ok: true as const };
  },
);

export const presenceLeft = ownerProcedure.workflows.presenceLeft.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.presence.left",
      workflowId: input.workflowId,
      memberId: context.member.id,
    });
    return { ok: true as const };
  },
);

export const globalSettingsGet =
  ownerProcedure.workflows.globalSettingsGet.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    return getWorkflowGlobalSettings(context.workspaceId);
  });

export const globalSettingsUpdate =
  ownerProcedure.workflows.globalSettingsUpdate.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "workflows");
      return updateWorkflowGlobalSettings(context.workspaceId, input);
    },
  );

export const overview = ownerProcedure.workflows.overview.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const workflows = await listWorkflows(context.workspaceId, {
      folderId: null,
      search: "",
      page: 1,
      pageSize: 10_000,
    });
    const enrollments = (
      await Promise.all(
        workflows.items.map((workflow) =>
          listEnrollments(context.workspaceId, workflow.id, 1, 10_000),
        ),
      )
    ).flatMap((result) => result.items);
    const logCounts = await countWorkflowLogs(
      context.workspaceId,
      workflows.items.map((workflow) => workflow.id),
    );

    const now = Date.now();
    const weekly = Array.from({ length: 7 }, (_, index) => {
      const start = new Date(now - (6 - index) * 7 * 86_400_000);
      const end = new Date(start.getTime() + 7 * 86_400_000);
      return {
        week: start.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        count: enrollments.filter((item) => {
          const date = Date.parse(item.startedAt);
          return date >= start.getTime() && date < end.getTime();
        }).length,
      };
    });

    return {
      totalWorkflows: workflows.total,
      publishedWorkflows: workflows.items.filter(
        (item) => item.status === "published",
      ).length,
      totalEnrollments: enrollments.length,
      weeklyEnrollments: weekly,
      errorCount: logCounts.failed,
      attemptedEnrollments: enrollments.length,
      matchedEnrollments: enrollments.filter(
        (item) => item.status !== "stopped",
      ).length,
      unmatchedEnrollments: enrollments.filter(
        (item) => item.status === "stopped",
      ).length,
    };
  },
);

export const list = ownerProcedure.workflows.list.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const result = await listWorkflows(context.workspaceId, input);
    return {
      items: result.items.map((item) => ({
        id: item.id,
        name: item.name,
        status: item.status,
        needsReview: item.needsReview,
        deletedAt: item.deletedAt,
        createdByUserId: item.createdByUserId,
        version: item.version,
        publishedVersion: item.publishedVersion,
        folderId: item.folderId,
        nodeCount: item.nodeCount,
        totalEnrolled: item.totalEnrolled,
        activeEnrolled: item.activeEnrolled,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        lastUpdated: item.updatedAt,
      })),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
    };
  },
);

export const get = ownerProcedure.workflows.get.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    return detail(await loadOwned(context.workspaceId, input.id));
  },
);

export const create = ownerProcedure.workflows.create.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const document = input.document ?? emptyWorkflowDocument();
    assertGraphValid(document);
    const record = await createWorkflow(context.workspaceId, {
      name: input.name,
      folderId: input.folderId,
      document: document as Parameters<typeof createWorkflow>[1]["document"],
      needsReview: workflowReviewPolicy(context.member.role).needsReview,
      createdByUserId: context.user.id,
    });
    const result = detail(record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(record),
      revision: result.revision,
    });
    return result;
  },
);

export const update = ownerProcedure.workflows.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const current = await loadOwned(context.workspaceId, input.id);
    if (!canManageWorkflow(context.member.role, context.user.id, current)) {
      throw new ForbiddenError();
    }
    const revision = input.expectedVersion ?? current.revision;
    const nextDocument = input.document ?? requireDocument(current);
    if (input.document) assertGraphValid(nextDocument);
    const record = await updateWorkflow(
      context.workspaceId,
      input.id,
      revision,
      {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
        ...(input.document
          ? {
              document: input.document as Parameters<
                typeof updateWorkflow
              >[3]["document"],
            }
          : {}),
      },
    );
    if (!record) throw new WorkflowVersionConflictError();
    await recordWorkflowVersion({
      workspaceId: context.workspaceId,
      workflowId: record.id,
      document: record.document as Parameters<
        typeof recordWorkflowVersion
      >[0]["document"],
      status: "draft",
    });
    const result = detail(record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(record),
      revision: result.revision,
    });
    return result;
  },
);

export const remove = ownerProcedure.workflows.remove.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const current = await loadOwned(context.workspaceId, input.id);
    if (!canManageWorkflow(context.member.role, context.user.id, current)) {
      throw new ForbiddenError();
    }
    const trashed = await trashWorkflow(context.workspaceId, input.id);
    if (!trashed) throw new WorkflowNotFoundError();
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.deleted",
      workflowId: input.id,
    });
    return { ok: true as const };
  },
);

export const publish = ownerProcedure.workflows.publish.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const current = await loadOwned(context.workspaceId, input.id);
    if (!canManageWorkflow(context.member.role, context.user.id, current)) {
      throw new ForbiddenError();
    }
    if (!canPublishWorkflow(current.needsReview)) {
      throw new WorkflowNeedsReviewError();
    }
    if (context.member.role === "member" && !current.needsReview) {
      throw new WorkflowNeedsReviewError();
    }
    const issues = validateWorkflowGraph(requireDocument(current));
    if (issues.length > 0) {
      throw new WorkflowGraphInvalidError({ data: { issues } });
    }
    const result = await publishWorkflow(
      context.workspaceId,
      input.id,
      input.expectedVersion,
    );
    if (result.conflict || !result.record)
      throw new WorkflowVersionConflictError();
    await recordWorkflowVersion({
      workspaceId: context.workspaceId,
      workflowId: result.record.id,
      document: result.record.document as Parameters<
        typeof recordWorkflowVersion
      >[0]["document"],
      status: "published",
    });
    const published = detail(result.record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.status",
      workflowId: input.id,
      status: "published",
      revision: published.revision,
    });
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(result.record),
      revision: published.revision,
    });
    return published;
  },
);

export const approve = ownerProcedure.workflows.approve.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    if (!workflowReviewPolicy(context.member.role).canApprove) {
      throw new ForbiddenError();
    }
    const record = await approveWorkflow(context.workspaceId, input.id);
    if (!record) throw new WorkflowNotFoundError();
    const result = detail(record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(record),
      revision: result.revision,
    });
    return result;
  },
);

export const submitForReview = ownerProcedure.workflows.submitForReview.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const current = await loadOwned(context.workspaceId, input.id);
    if (!canManageWorkflow(context.member.role, context.user.id, current)) {
      throw new ForbiddenError();
    }
    const record = await submitWorkflowForReview(context.workspaceId, input.id);
    if (!record) throw new WorkflowNotFoundError();
    const result = detail(record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(record),
      revision: result.revision,
    });
    return result;
  },
);

export const restoreFromTrash =
  ownerProcedure.workflows.restoreFromTrash.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "workflows");
      if (!workflowReviewPolicy(context.member.role).canApprove) {
        throw new ForbiddenError();
      }
      const record = await restoreWorkflow(context.workspaceId, input.id);
      if (!record) throw new WorkflowNotFoundError();
      const result = detail(record);
      void publishWorkspaceEvent(context.workspaceId, {
        type: "workflow.upserted",
        workflow: summary(record),
        revision: result.revision,
      });
      return result;
    },
  );

export const unpublish = ownerProcedure.workflows.unpublish.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.id);
    const result = await unpublishWorkflow(
      context.workspaceId,
      input.id,
      input.expectedVersion,
    );
    if (result.conflict || !result.record)
      throw new WorkflowVersionConflictError();
    const draft = detail(result.record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.status",
      workflowId: input.id,
      status: "draft",
      revision: draft.revision,
    });
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(result.record),
      revision: draft.revision,
    });
    return draft;
  },
);

export const versions = ownerProcedure.workflows.versions.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.id);
    const rows = await listSnapshots(context.workspaceId, input.id);
    return rows.map((row) => {
      const parsed = workflowDocumentSchema.safeParse(row.document);
      if (!parsed.success)
        throw new Error("A stored workflow snapshot failed validation.");
      return {
        id: row.id,
        version: row.version,
        document: parsed.data,
        createdAt: row.createdAt,
      };
    });
  },
);

export const history = ownerProcedure.workflows.history.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.id);
    const rows = await listWorkflowVersions(context.workspaceId, input.id);
    return rows.map((row) => {
      const parsed = workflowDocumentSchema.safeParse(row.document);
      if (!parsed.success)
        throw new Error("A stored workflow version failed validation.");
      return {
        id: row.id,
        number: row.number,
        document: parsed.data,
        status: row.status === "published" ? "published" : "draft",
        createdAt: row.createdAt,
      };
    });
  },
);

export const restore = ownerProcedure.workflows.restore.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.id);
    const versions = await listWorkflowVersions(context.workspaceId, input.id);
    const version = versions.find((item) => item.id === input.versionId);
    if (!version) throw new WorkflowNotFoundError();
    const document = workflowDocumentSchema.safeParse(version.document);
    if (!document.success)
      throw new Error("A stored workflow version failed validation.");
    const record = await updateWorkflow(
      context.workspaceId,
      input.id,
      input.expectedVersion,
      {
        document: document.data as Parameters<
          typeof updateWorkflow
        >[3]["document"],
      },
    );
    if (!record) throw new WorkflowVersionConflictError();
    const result = detail(record);
    void publishWorkspaceEvent(context.workspaceId, {
      type: "workflow.upserted",
      workflow: summary(record),
      revision: result.revision,
    });
    return result;
  },
);

export const listFolders = ownerProcedure.workflows.listFolders.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    return listWorkflowFolders(context.workspaceId);
  },
);

export const createFolder = ownerProcedure.workflows.createFolder.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    try {
      return await createWorkflowFolder(context.workspaceId, input.name);
    } catch (error) {
      if (isUniqueViolation(error, "workflow_folders_workspace_id_name_key")) {
        const folders = await listWorkflowFolders(context.workspaceId);
        return folders.find((folder) => folder.name === input.name)!;
      }
      throw error;
    }
  },
);

export const deleteFolder = ownerProcedure.workflows.deleteFolder.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const result = await deleteWorkflowFolder(context.workspaceId, input.id);
    if (result === "not_found") throw new WorkflowFolderNotFoundError();
    if (result === "in_use") throw new WorkflowFolderInUseError();
    return { ok: true as const };
  },
);

export const templates = ownerProcedure.workflows.templates.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    return WORKFLOW_TEMPLATES.map((template) => ({ ...template }));
  },
);

function templateDocument(templateId: string, name: string): WorkflowDocument {
  const document = emptyWorkflowDocument();
  const definitions: Record<string, Array<{ kind: string; name: string }>> = {
    "email-drip": [
      { kind: "contactCreated", name: "Contact created" },
      { kind: "wait", name: "Wait 1 day" },
      { kind: "aiMessage", name: "Send message" },
      { kind: "wait", name: "Wait 3 days" },
      { kind: "aiMessage", name: "Follow-up message" },
    ],
    "appointment-confirmation": [
      { kind: "appointmentBooked", name: "Customer booked appointment" },
      { kind: "aiMessage", name: "Confirmation message" },
      { kind: "wait", name: "Wait 1 day" },
      { kind: "aiMessage", name: "Reminder message" },
    ],
    "faq-auto-reply": [
      { kind: "inboundWebhook", name: "Inbound webhook" },
      { kind: "ifElse", name: "Check question" },
      { kind: "aiMessage", name: "FAQ answer" },
    ],
  };
  const steps = definitions[templateId] ?? definitions["email-drip"]!;
  void name;
  document.nodes = steps.map((step, index) => ({
    id: randomUUID(),
    type: index === 0 ? "trigger" : "action",
    kind: step.kind as WorkflowDocument["nodes"][number]["kind"],
    name: step.name,
    position: { x: 120 + index * 240, y: 220 },
    config:
      step.kind === "wait"
        ? { timePeriod: 1, unit: "days", actionName: "Wait" }
        : step.kind === "ifElse"
          ? {
              actionName: "Condition",
              branches: [
                {
                  segments: [
                    {
                      field: "email",
                      operator: "exists",
                      value: "",
                      join: "AND",
                    },
                  ],
                },
              ],
            }
          : {},
  }));
  document.edges = document.nodes.slice(0, -1).map((node, index) => ({
    id: randomUUID(),
    source: node.id,
    target: document.nodes[index + 1]!.id,
    sourceHandle: "out",
    label: "",
  }));
  return document;
}

export const createFromTemplate =
  ownerProcedure.workflows.createFromTemplate.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "workflows");
      const template = WORKFLOW_TEMPLATES.find(
        (t) => t.id === input.templateId,
      )!;
      const name = input.name?.trim() || template.name;
      const record = await createWorkflow(context.workspaceId, {
        name,
        folderId: null,
        document: templateDocument(input.templateId, name) as Parameters<
          typeof createWorkflow
        >[1]["document"],
        needsReview: workflowReviewPolicy(context.member.role).needsReview,
        createdByUserId: context.user.id,
      });
      return detail(record);
    },
  );

const draftSchema = z.object({
  name: z.string().min(1).max(120),
  steps: z
    .array(
      z.object({
        kind: z.enum([
          ...(WORKFLOW_KINDS as readonly string[]),
          ...(WORKFLOW_ACTIONS as readonly string[]),
        ] as [string, ...string[]]),
        name: z.string().min(1).max(120),
      }),
    )
    .min(1)
    .max(12),
});

export const aiDraft = ownerProcedure.workflows.aiDraft.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const spec = AGENT_MODELS.answer;
    const kinds = [...WORKFLOW_KINDS, ...WORKFLOW_ACTIONS].join(", ");
    let generated: z.infer<typeof draftSchema>;
    try {
      const result = await generateText({
        model: languageModel(spec),
        system:
          "You design simple automations. Return a short name and an ordered list of steps. The first step must be a trigger. Use only the allowed kinds.",
        prompt: `Allowed kinds: ${kinds}\nRequested automation: ${input.prompt}`,
        output: Output.object({ schema: draftSchema }),
        providerOptions: reasoningOptions(spec),
        maxOutputTokens: 400,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(12_000),
      });
      generated = result.output;
    } catch {
      return {
        name: "AI draft",
        document: templateDocument("email-drip", "AI draft"),
        note: "The AI gateway was unavailable, so a starter workflow was created instead.",
      };
    }
    const steps = generated.steps.filter((step, index) =>
      index === 0
        ? (WORKFLOW_KINDS as readonly string[]).includes(step.kind)
        : (WORKFLOW_ACTIONS as readonly string[]).includes(step.kind),
    );
    if (steps.length === 0) {
      return {
        name: generated.name || "AI draft",
        document: templateDocument("email-drip", generated.name),
        note: "A starter workflow was created from your prompt.",
      };
    }
    const document = emptyWorkflowDocument();
    document.nodes = steps.map((step, index) => ({
      id: randomUUID(),
      type: index === 0 ? "trigger" : "action",
      kind: step.kind as WorkflowDocument["nodes"][number]["kind"],
      name: step.name,
      position: { x: 120 + index * 240, y: 220 },
      config: step.kind === "wait" ? { timePeriod: 1, unit: "days" } : {},
    }));
    document.edges = document.nodes.slice(0, -1).map((node, index) => ({
      id: randomUUID(),
      source: node.id,
      target: document.nodes[index + 1]!.id,
      sourceHandle: "out",
      label: "",
    }));
    return {
      name: generated.name,
      document,
      note: "Drafted with the Neon AI Gateway. Review each step before publishing.",
    };
  },
);

export const test = ownerProcedure.workflows.test.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.id);
    const document = input.document;
    const trigger =
      document.nodes.find((node) => node.type === "trigger")?.kind ??
      "contactCreated";
    const steps = simulate(document, trigger, {
      email: input.contact.email,
      firstName: input.contact.firstName,
      lastName: input.contact.lastName,
      tags: input.contact.tags,
    });
    return {
      ok: steps.every((step) => step.status !== "failed"),
      steps,
      message:
        steps.length === 0
          ? "Add a trigger and at least one step before testing."
          : `Simulated ${steps.length} step${steps.length === 1 ? "" : "s"} with test contact data. Nothing was saved.`,
    };
  },
);

export const testStep = ownerProcedure.workflows.testStep.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    if (
      input.node.type !== "action" ||
      !["webhook", "customWebhook"].includes(input.node.kind)
    ) {
      throw new Error("Only REST webhook steps can be tested individually.");
    }
    const response = await requestWorkflowStepTest({
      workspaceId: context.workspaceId,
      node: input.node,
      input: input.input,
    });
    if (!response) throw new Error("The jobs service could not be reached.");
    const result = workflowStepTestResponseSchema.safeParse(
      await response.json(),
    );
    if (!result.success)
      throw new Error("The jobs service returned an invalid response.");
    return result.data;
  },
);

export const enrollments = ownerProcedure.workflows.enrollments.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.workflowId);
    const result = await listEnrollments(
      context.workspaceId,
      input.workflowId,
      input.page,
      input.pageSize,
    );
    return {
      items: result.items.map((item) => ({
        id: item.id,
        workflowId: item.workflowId,
        contactKey: item.contactKey,
        status: item.status,
        startedAt: item.startedAt,
        finishedAt: item.finishedAt,
      })),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
    };
  },
);

export const runStatus = ownerProcedure.workflows.runStatus.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.workflowId);
    const result = await getWorkflowRunStatus(
      context.workspaceId,
      input.workflowId,
    );
    const toLog = (item: (typeof result.latestLogs)[number]) => ({
      id: item.id,
      workflowId: item.workflowId,
      runId: item.runId,
      stepId: item.stepId,
      stepName: item.stepName,
      status: item.status,
      message: item.message,
      createdAt: item.createdAt,
      durationMs: item.durationMs,
      attempt: item.attempt,
    });
    return {
      runId: result.runId,
      isRunning: result.isRunning,
      latestLogs: result.latestLogs.map(toLog),
      steps: result.steps.map((item) => ({
        ...toLog(item),
        stepId: item.stepId,
      })),
    };
  },
);

export const runFailure = ownerProcedure.workflows.runFailure.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    return getWorkflowRunFailure(context.workspaceId, input.runId);
  },
);

export const retryRun = ownerProcedure.workflows.retryRun.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const requeued = await retryFailedWorkflowRun(
      context.workspaceId,
      input.runId,
    );
    if (!requeued) {
      throw errors.NOT_FOUND({
        message: "This run isn't failed, so it can't be retried.",
      });
    }
    after(requestWorkflow(context.workspaceId));
    return { ok: true };
  },
);

export const stopRun = ownerProcedure.workflows.stopRun.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    const stopped = await stopWorkflowRun(context.workspaceId, input.runId);
    if (!stopped) {
      throw errors.NOT_FOUND({
        message: "This run is no longer active.",
      });
    }
    return { ok: true };
  },
);

export const logs = ownerProcedure.workflows.logs.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "workflows");
    await loadOwned(context.workspaceId, input.workflowId);
    const result = await listLogs(
      context.workspaceId,
      input.workflowId,
      input.page,
      input.pageSize,
      input.runId,
    );
    return {
      items: result.items.map((item) => ({
        id: item.id,
        workflowId: item.workflowId,
        runId: item.runId,
        stepId: item.stepId,
        stepName: item.stepName,
        status: item.status,
        message: item.message,
        createdAt: item.createdAt,
        durationMs: item.durationMs,
        attempt: item.attempt,
      })),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
    };
  },
);
