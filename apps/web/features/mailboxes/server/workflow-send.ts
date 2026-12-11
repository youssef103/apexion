import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { findMailboxByAddress, getWorkspaceFeatures } from "@systemcraft/db";
import {
  isLocationFeatureEnabled,
  workflowSendEmailRequestSchema,
  type WorkflowSendEmailResult,
} from "@systemcraft/shared";
import {
  looksLikeHtml,
  richTextToPlain,
  sanitizeRichHtml,
} from "@/lib/rich-text/rich-text";
import { env } from "@/platform/config/env";
import { describeSendOutcome, sendFromMailbox } from "./send";

const MAX_LIFETIME_MS = 60_000;

/** The signature the jobs function sends: HMAC-SHA256 of the raw body. */
export function workflowSendSignature(secret: string, rawBody: string): string {
  return createHmac("sha256", secret)
    .update(`workflow-send-email:${rawBody}`)
    .digest("hex");
}

/**
 * Sends the email of a workflow "Send email" step. Only the jobs function can
 * call this: the body is signed with FUNCTIONS_SECRET and expires within a
 * minute. The step's idempotency key makes a retried run a no-op.
 */
export async function handleWorkflowSendEmail(
  rawBody: string,
  signature: string | null,
): Promise<WorkflowSendEmailResult | "unauthorized" | "invalid"> {
  const secret = env.FUNCTIONS_SECRET;
  if (!secret || !signature || !/^[a-f0-9]{64}$/.test(signature)) {
    return "unauthorized";
  }
  const expected = Buffer.from(workflowSendSignature(secret, rawBody), "hex");
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
    return "unauthorized";
  }
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return "invalid";
  }
  const parsed = workflowSendEmailRequestSchema.safeParse(json);
  if (!parsed.success) return "invalid";
  const request = parsed.data;
  const remaining = request.expiresAt - Date.now();
  if (remaining <= 0 || remaining > MAX_LIFETIME_MS) return "unauthorized";
  if (
    !isLocationFeatureEnabled(
      await getWorkspaceFeatures(request.workspaceId),
      "workflowEmail",
    )
  ) {
    return {
      status: "skipped",
      detail: "Send email skipped: workflow emails are turned off",
    };
  }

  let mailboxId: string | null = null;
  if (request.mailbox.trim()) {
    const mailbox = await findMailboxByAddress(
      request.workspaceId,
      request.mailbox,
    );
    if (!mailbox) {
      return {
        status: "skipped",
        detail: `Send email skipped: no mailbox ${request.mailbox} in this workspace`,
      };
    }
    mailboxId = mailbox.id;
  }
  // The step's message is edited as rich text; older steps hold plain text.
  const rich = looksLikeHtml(request.body);
  const html = rich ? sanitizeRichHtml(request.body) : "";
  if (rich && !html) {
    return {
      status: "skipped",
      detail: "Send email skipped: the message is empty",
    };
  }
  const outcome = await sendFromMailbox({
    workspaceId: request.workspaceId,
    mailboxId,
    purpose: "workflow",
    idempotencyKey: `workflow:${request.idempotencyKey}`,
    email: {
      to: [request.to],
      subject: request.subject,
      text: rich ? richTextToPlain(html) : request.body,
      ...(rich ? { html } : {}),
    },
  });
  switch (outcome.status) {
    case "sent":
      return { status: "sent", detail: `Sent email to ${request.to}` };
    case "duplicate":
      return {
        status: "duplicate",
        detail: `Email to ${request.to} was already sent`,
      };
    case "no_mailbox":
    case "unavailable":
      return {
        status: "skipped",
        detail: `Send email skipped: ${describeSendOutcome(outcome)}`,
      };
    case "over_budget":
    case "failed":
      return { status: "failed", detail: describeSendOutcome(outcome) };
    default: {
      const unhandled: never = outcome;
      return { status: "failed", detail: String(unhandled) };
    }
  }
}
