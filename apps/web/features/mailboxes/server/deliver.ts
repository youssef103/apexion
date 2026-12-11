import "server-only";
import { getMailbox } from "@systemcraft/db";
import { sendFromMailbox } from "./send";

export type ConversationEmailInput = {
  workspaceId: string;
  messageId: string;
  mailboxId: string;
  to: string;
  cc?: readonly string[];
  bcc?: readonly string[];
  /** Overrides the mailbox's display name for this email. */
  fromName?: string | null;
  subject: string;
  text: string;
  /** Sanitized HTML; with it the email goes out as text plus HTML. */
  html?: string | null;
  inReplyTo: string | null;
  attachments: { filename: string; content: Buffer; contentType: string }[];
  /** The agent's replies are marked as auto-replies so other responders don't answer them. */
  automated: boolean;
};

/**
 * Sends an Inbox reply from the conversation's mailbox. A disconnected
 * mailbox makes the conversation read-only, so nothing is sent.
 */
export async function deliverConversationEmail(
  input: ConversationEmailInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const mailbox = await getMailbox(input.workspaceId, input.mailboxId);
  if (!mailbox) return { ok: false, error: "The mailbox no longer exists." };
  if (mailbox.status === "disconnected") {
    return {
      ok: false,
      error: "This mailbox is disconnected, so the conversation is read-only.",
    };
  }
  const outcome = await sendFromMailbox({
    workspaceId: input.workspaceId,
    mailboxId: mailbox.id,
    purpose: "reply",
    idempotencyKey: `reply:${input.messageId}`,
    fromName: input.fromName ?? null,
    email: {
      to: [input.to],
      ...(input.cc?.length ? { cc: input.cc } : {}),
      ...(input.bcc?.length ? { bcc: input.bcc } : {}),
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: `<div dir="auto">${input.html}</div>` } : {}),
      ...(input.inReplyTo ? { inReplyTo: input.inReplyTo } : {}),
      attachments: input.attachments,
      ...(input.automated
        ? {
            headers: {
              "Auto-Submitted": "auto-replied",
              "X-Auto-Response-Suppress": "All",
            },
          }
        : {}),
    },
  });
  switch (outcome.status) {
    case "sent":
    case "duplicate":
      return { ok: true };
    case "no_mailbox":
      return { ok: false, error: "No mailbox is connected." };
    case "unavailable":
      return { ok: false, error: outcome.reason };
    case "over_budget":
      return {
        ok: false,
        error:
          "This mailbox reached its sending limit for the last 24 hours. Try again later.",
      };
    case "failed":
      return { ok: false, error: outcome.error };
    default: {
      const unhandled: never = outcome;
      return { ok: false, error: String(unhandled) };
    }
  }
}
