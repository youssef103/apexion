import "server-only";
import {
  getWorkspaceFeatures,
  finishMailboxSend,
  getDefaultMailbox,
  getMailbox,
  mailboxUsage,
  reserveMailboxSend,
  type MailboxRecord,
} from "@systemcraft/db";
import {
  isLocationFeatureEnabled,
  mailboxProviderFeatures,
  type MailboxSendPurpose,
} from "@systemcraft/shared";
import { remainingFor } from "./budget";
import { withEmailSignature } from "./email-signature";
import { envelopeRecipients, type OutgoingEmail } from "./mime";
import { MailboxProviderError } from "./providers/types";
import {
  adapterFor,
  failureMessage,
  noteProviderFailure,
  providerContext,
} from "./runtime";
import { getDefaultMailboxSignature } from "./signature-settings";

export type MailboxSendOutcome =
  | { status: "sent"; mailboxId: string; messageId: string }
  | { status: "duplicate"; mailboxId: string }
  | { status: "no_mailbox" }
  | { status: "unavailable"; mailboxId: string; reason: string }
  | { status: "over_budget"; mailboxId: string }
  | { status: "failed"; mailboxId: string; error: string };

export type MailboxSendRequest = {
  workspaceId: string;
  /** A mailbox id; null or missing uses the workspace default. */
  mailboxId?: string | null;
  purpose: MailboxSendPurpose;
  /** Same key, same send: a retry never sends twice. */
  idempotencyKey: string | null;
  /** Overrides the mailbox's display name on this email only. */
  fromName?: string | null;
  email: Omit<OutgoingEmail, "from">;
};

async function resolveMailbox(
  workspaceId: string,
  mailboxId: string | null | undefined,
): Promise<MailboxRecord | null> {
  return mailboxId
    ? getMailbox(workspaceId, mailboxId)
    : getDefaultMailbox(workspaceId);
}

/**
 * Sends one message through a workspace mailbox: checks it is connected and
 * within its rolling 24-hour budget, records the send (which makes it
 * idempotent and counts it at once), then hands it to the provider.
 */
export async function sendFromMailbox(
  request: MailboxSendRequest,
): Promise<MailboxSendOutcome> {
  const mailbox = await resolveMailbox(request.workspaceId, request.mailboxId);
  if (!mailbox) return { status: "no_mailbox" };
  const features = await getWorkspaceFeatures(request.workspaceId);
  if (
    !isLocationFeatureEnabled(
      features,
      mailboxProviderFeatures[mailbox.provider],
    )
  ) {
    return {
      status: "unavailable",
      mailboxId: mailbox.id,
      reason: "This mailbox's email provider is turned off in Features.",
    };
  }
  if (mailbox.status !== "connected") {
    return {
      status: "unavailable",
      mailboxId: mailbox.id,
      reason:
        mailbox.status === "disconnected"
          ? "The mailbox is disconnected."
          : (mailbox.statusDetail ?? "The mailbox needs reconnecting."),
    };
  }
  // Cc and Bcc addresses count against the budget like To addresses.
  const recipients = envelopeRecipients({
    ...request.email,
    from: { address: mailbox.address, name: null },
  }).length;
  const usage = await mailboxUsage(request.workspaceId, mailbox.id);
  if (remainingFor(request.purpose, mailbox, usage) < recipients) {
    return { status: "over_budget", mailboxId: mailbox.id };
  }
  const signature = await getDefaultMailboxSignature(request.workspaceId);
  const reserved = await reserveMailboxSend(request.workspaceId, {
    mailboxId: mailbox.id,
    purpose: request.purpose,
    recipients,
    idempotencyKey: request.idempotencyKey,
    recipient: request.email.to[0] ?? null,
  });
  if (!reserved) return { status: "duplicate", mailboxId: mailbox.id };

  try {
    const messageId = await adapterFor(mailbox.provider).send(
      providerContext(mailbox),
      {
        ...withEmailSignature(request.email, signature),
        from: {
          address: mailbox.address,
          name: request.fromName || mailbox.displayName,
        },
      },
    );
    await finishMailboxSend(request.workspaceId, reserved.id, { ok: true });
    return { status: "sent", mailboxId: mailbox.id, messageId };
  } catch (error) {
    const message = failureMessage(error);
    await finishMailboxSend(request.workspaceId, reserved.id, {
      ok: false,
      error: message,
    });
    await noteProviderFailure(mailbox, error);
    return { status: "failed", mailboxId: mailbox.id, error: message };
  }
}

/** One line an owner can read for any outcome that isn't a send. */
export function describeSendOutcome(outcome: MailboxSendOutcome): string {
  switch (outcome.status) {
    case "sent":
      return "Sent.";
    case "duplicate":
      return "Already sent.";
    case "no_mailbox":
      return "No mailbox is connected.";
    case "unavailable":
      return outcome.reason;
    case "over_budget":
      return "The mailbox reached its sending limit for the last 24 hours.";
    case "failed":
      return outcome.error;
    default: {
      const unhandled: never = outcome;
      return String(unhandled);
    }
  }
}

/**
 * Sends one queued campaign message that `claimCampaignSends` already counted
 * against the budget, and records how it went.
 */
export async function sendClaimedMessage(
  mailbox: MailboxRecord,
  sendId: string,
  email: Omit<OutgoingEmail, "from">,
  /** The workspace's default signature when the caller already read it (one read per batch). */
  preloaded?: { signature: string | null },
): Promise<{ ok: true } | { ok: false; error: string; mailboxDown: boolean }> {
  // Read before the provider call: a settings error is ours, not the
  // mailbox's, so it must not count as a provider failure.
  let signature: string | null;
  try {
    signature = preloaded
      ? preloaded.signature
      : await getDefaultMailboxSignature(mailbox.workspaceId);
  } catch (error) {
    const message = failureMessage(error);
    await finishMailboxSend(mailbox.workspaceId, sendId, {
      ok: false,
      error: message,
    });
    return { ok: false, error: message, mailboxDown: false };
  }
  try {
    await adapterFor(mailbox.provider).send(providerContext(mailbox), {
      ...withEmailSignature(email, signature),
      from: { address: mailbox.address, name: mailbox.displayName },
    });
    await finishMailboxSend(mailbox.workspaceId, sendId, { ok: true });
    return { ok: true };
  } catch (error) {
    const message = failureMessage(error);
    await finishMailboxSend(mailbox.workspaceId, sendId, {
      ok: false,
      error: message,
    });
    await noteProviderFailure(mailbox, error);
    const kind = error instanceof MailboxProviderError ? error.kind : null;
    return {
      ok: false,
      error: message,
      mailboxDown: kind === "auth" || kind === "rate_limit",
    };
  }
}
