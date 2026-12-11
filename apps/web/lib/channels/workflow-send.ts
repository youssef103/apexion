import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getChannelAccount, getWorkspaceFeatures } from "@systemcraft/db";
import {
  workflowSendMessageRequestSchema,
  type WorkflowSendEmailResult,
} from "@systemcraft/shared";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { env } from "@/platform/config/env";
import { decryptChannelCredentials } from "./credentials";
import { sendToChannel } from "./providers";

const MAX_LIFETIME_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The signature the jobs function sends: HMAC-SHA256 of the raw body. */
export function workflowMessageSignature(
  secret: string,
  rawBody: string,
): string {
  return createHmac("sha256", secret)
    .update(`workflow-send-message:${rawBody}`)
    .digest("hex");
}

/**
 * A phone number the providers accept: digits with an optional leading `+`.
 * SMS wants `+` (E.164); WhatsApp wants digits only. Returns null when there
 * are too few digits to be a number.
 */
export function normalizePhone(
  value: string,
  channel: "sms" | "whatsapp",
): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return channel === "sms" ? `+${digits}` : digits;
}

/**
 * Sends the text of a workflow "Send SMS" or "Send WhatsApp" step through the
 * workspace's connected channel. Only the jobs function can call this: the
 * body is signed with FUNCTIONS_SECRET and expires within a minute. A step's
 * idempotency key allows one send attempt, so a retried run never texts twice.
 */
export async function handleWorkflowSendMessage(
  rawBody: string,
  signature: string | null,
): Promise<WorkflowSendEmailResult | "unauthorized" | "invalid"> {
  const secret = env.FUNCTIONS_SECRET;
  if (!secret || !signature || !/^[a-f0-9]{64}$/.test(signature)) {
    return "unauthorized";
  }
  const expected = Buffer.from(
    workflowMessageSignature(secret, rawBody),
    "hex",
  );
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
    return "unauthorized";
  }
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return "invalid";
  }
  const parsed = workflowSendMessageRequestSchema.safeParse(json);
  if (!parsed.success) return "invalid";
  const request = parsed.data;
  const remaining = request.expiresAt - Date.now();
  if (remaining <= 0 || remaining > MAX_LIFETIME_MS) return "unauthorized";

  const label = request.channel === "sms" ? "SMS" : "WhatsApp";
  const features = await getWorkspaceFeatures(request.workspaceId);
  if (!features.workflows) {
    return {
      status: "skipped",
      detail: `Send ${label} skipped: workflows are turned off`,
    };
  }
  const to = normalizePhone(request.to, request.channel);
  if (!to) {
    return {
      status: "skipped",
      detail: `Send ${label} skipped: no valid phone number on this run`,
    };
  }
  const account = await getChannelAccount(
    request.workspaceId,
    request.channel,
  );
  if (!account?.enabled) {
    return {
      status: "skipped",
      detail: `Send ${label} skipped: no ${label} channel is connected`,
    };
  }
  let credentials: ReturnType<typeof decryptChannelCredentials>;
  try {
    credentials = decryptChannelCredentials(account.credentials);
  } catch {
    return {
      status: "failed",
      detail: `Send ${label} failed: the connected ${label} credentials cannot be read`,
    };
  }
  // One attempt per step. A failed attempt is reported as failed, not retried
  // silently: texting twice costs money and annoys people.
  const attempt = await checkSharedLimit({
    key: `workflow-message:${request.idempotencyKey}`,
    limit: 1,
    windowMs: DAY_MS,
  });
  if (!attempt.allowed) {
    return {
      status: "failed",
      detail: `Send ${label} was already attempted for this step; check the earlier log entry`,
    };
  }
  const result = await sendToChannel({
    credentials,
    to,
    text: request.body,
    attachmentUrls: [],
    attachmentMimes: [],
  });
  if (!result.ok) {
    return { status: "failed", detail: `Send ${label} failed: ${result.error}` };
  }
  return { status: "sent", detail: `Sent ${label} to ${to}` };
}
