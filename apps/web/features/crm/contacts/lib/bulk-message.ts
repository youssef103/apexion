import {
  dndBlockingField,
  type CrmBulkMessageChannel,
  type CrmBulkReason,
} from "@systemcraft/shared";

export type BulkMessageContact = {
  dnd: boolean;
  dndEmail: boolean;
  dndSms: boolean;
  emails: readonly { value: string }[];
  phones: readonly { value: string }[];
};

/**
 * What the workspace can do on the channel, before any contact is looked at:
 * the feature flag, and the connected account (SMS, WhatsApp) or default
 * mailbox (email).
 */
export type BulkChannelState = "ready" | "off" | "notConnected";

export type BulkMessageGate =
  { status: "ready" } | { status: "skipped"; reason: CrmBulkReason };

/**
 * Decides whether one contact can be messaged on a channel. A contact is
 * never messaged when the channel is off or not connected, when Do Not
 * Disturb blocks it, when the address is missing, or (SMS and WhatsApp,
 * which can't start a thread) when there is no open conversation to reply in.
 */
export function bulkMessageGate(input: {
  channel: CrmBulkMessageChannel;
  channelState: BulkChannelState;
  contact: BulkMessageContact | null;
  /** The address of the contact's open conversation on the channel, if any. */
  openConversationAddress: string | null;
}): BulkMessageGate {
  const { channel, contact } = input;
  if (input.channelState === "off") {
    return { status: "skipped", reason: "channelOff" };
  }
  if (input.channelState === "notConnected") {
    return {
      status: "skipped",
      reason: channel === "email" ? "noMailbox" : "channelNotConnected",
    };
  }
  if (!contact) return { status: "skipped", reason: "notFound" };
  if (dndBlockingField(contact, channel) !== null) {
    return { status: "skipped", reason: "dnd" };
  }
  const address =
    channel === "email"
      ? contact.emails[0]?.value.trim()
      : input.openConversationAddress?.trim() ||
        contact.phones[0]?.value.trim();
  if (!address) return { status: "skipped", reason: "noAddress" };
  if (channel !== "email" && input.openConversationAddress === null) {
    return { status: "skipped", reason: "noOpenConversation" };
  }
  return { status: "ready" };
}

/** Counts per outcome, so a partial failure is never reported as success. */
export function summarizeBulkResults(
  results: readonly { status: "done" | "skipped" | "failed" }[],
): { done: number; skipped: number; failed: number } {
  let done = 0;
  let skipped = 0;
  let failed = 0;
  for (const result of results) {
    if (result.status === "done") done += 1;
    else if (result.status === "skipped") skipped += 1;
    else failed += 1;
  }
  return { done, skipped, failed };
}
