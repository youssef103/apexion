import { createHmac, timingSafeEqual } from "node:crypto";
import { getWorkflowForWebhook } from "@systemcraft/db";
import { triggerNodeFor, type WorkflowDocument } from "@systemcraft/shared";
import {
  readBoundedBody,
  WEBHOOK_BODY_MAX_BYTES,
} from "@/lib/http/read-bounded-body";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { env } from "@/platform/config/env";

export const runtime = "nodejs";

function signature(workflowId: string): string {
  const secret = env.VISITOR_TOKEN_SECRET;
  if (!secret) return "";
  return createHmac("sha256", secret).update(workflowId).digest("hex");
}

function validSignature(workflowId: string, provided: string | null): boolean {
  const expected = signature(workflowId);
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Inbound webhook trigger. Authorization is the capability signature on the URL. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ workflowId: string }> },
): Promise<Response> {
  const { workflowId } = await params;
  const url = new URL(request.url);
  if (!validSignature(workflowId, url.searchParams.get("sig"))) {
    return Response.json({ error: "invalid_signature" }, { status: 403 });
  }

  const workflow = await getWorkflowForWebhook(workflowId);
  if (!workflow) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const document = workflow.document as WorkflowDocument;
  if (!triggerNodeFor(document, "inboundWebhook")) {
    return Response.json({ error: "no_webhook_trigger" }, { status: 400 });
  }

  const raw = await readBoundedBody(request, WEBHOOK_BODY_MAX_BYTES);
  if (!raw.ok) {
    return Response.json({ error: "payload_too_large" }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw.bytes));
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  const data =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  if (Object.keys(data).length > 100) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  const email = typeof data["email"] === "string" ? data["email"] : workflow.id;
  // Enqueue only: execution happens in the jobs function. A failed enqueue
  // returns 503 so the sender retries instead of the event being lost.
  try {
    await dispatchWorkflowTriggers(
      {
        workspaceId: workflow.workspaceId,
        triggerKind: "inboundWebhook",
        contactKey: email,
        contact: { email },
        data,
      },
      { strict: true },
    );
  } catch {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503 });
  }
  return Response.json({ ok: true }, { status: 202 });
}
