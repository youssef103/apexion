import "server-only";
import { after } from "next/server";
import {
  findPublishedWorkflowsByTrigger,
  getWorkspaceFeatures,
  enqueueWorkflowJob,
} from "@systemcraft/db";
import type { WorkflowTriggerKind } from "@systemcraft/shared";
import { requestWorkflow } from "@/lib/functions/client";

/**
 * Fires a workflow trigger from a server-side handler. `workspaceId` always
 * comes from the caller's procedure context, never from client input. The
 * queue write happens before the response is returned; the durable worker is
 * kicked off afterwards and Postgres remains the store.
 */
export async function dispatchWorkflowTriggers(
  input: {
    workspaceId: string;
    triggerKind: WorkflowTriggerKind;
    contactKey: string;
    contact?: Record<string, unknown>;
    data?: Record<string, unknown>;
  },
  options: { strict?: boolean } = {},
): Promise<void> {
  try {
    const features = await getWorkspaceFeatures(input.workspaceId);
    if (!features.workflows) return;
    const workflows = await findPublishedWorkflowsByTrigger(
      input.workspaceId,
      input.triggerKind,
    );
    if (workflows.length === 0) return;

    const contact = input.contact ?? {};
    const data = input.data ?? {};
    const dataKey = stableKey(data);
    for (const workflow of workflows) {
      const result = await enqueueWorkflowJob({
        workspaceId: input.workspaceId,
        workflowId: workflow.id,
        enrollmentId: null,
        runId: null,
        kind: "enroll",
        payload: {
          workflowId: workflow.id,
          publishedVersion: workflow.publishedVersion,
          triggerKind: input.triggerKind,
          contactKey: input.contactKey,
          contact,
          data,
        } as Parameters<typeof enqueueWorkflowJob>[0]["payload"],
        idempotencyKey: `${workflow.id}:${input.triggerKind}:${input.contactKey}:${dataKey}`,
      });
      if (!result.duplicate) {
        after(requestWorkflow(input.workspaceId));
      }
    }
  } catch (error) {
    // An in-app write must never fail because of a trigger. A webhook caller
    // passes `strict` so a lost enqueue becomes an error the sender retries.
    if (options.strict) throw error;
    console.error("workflow dispatch failed", error);
  }
}

/** Short deterministic key over untrusted event data, for idempotency. */
function stableKey(value: Record<string, unknown>): string {
  const keys = Object.keys(value).sort();
  return keys
    .map((key) => `${key}=${String(value[key]).slice(0, 80)}`)
    .join("&")
    .slice(0, 200);
}
