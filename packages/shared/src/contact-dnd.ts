import type { Channel } from "./schemas/channels.ts";

/** The contact switches that can block replies on a channel. */
export const CONTACT_DND_FIELDS = ["dnd", "dndEmail", "dndSms"] as const;
export type ContactDndField = (typeof CONTACT_DND_FIELDS)[number];

export type ContactDndState = {
  dnd: boolean;
  dndEmail: boolean;
  dndSms: boolean;
};

/**
 * Which DND switch blocks replying to a contact on a channel, or null.
 * "All channels" covers every messaging channel; email and SMS also have
 * their own switch. Website chat is never blocked: the visitor is on the
 * site talking to you right now. Inbound messages are never blocked.
 */
export function dndBlockingField(
  contact: ContactDndState,
  channel: Channel,
): ContactDndField | null {
  if (channel === "widget") return null;
  if (contact.dnd) return "dnd";
  if (channel === "email" && contact.dndEmail) return "dndEmail";
  if (channel === "sms" && contact.dndSms) return "dndSms";
  return null;
}
