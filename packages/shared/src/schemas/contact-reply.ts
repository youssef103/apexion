import * as z from "zod";
import {
  MESSAGE_MAX_LENGTH,
  conversationSummarySchema,
} from "./conversation.ts";
import { CONTACT_DND_FIELDS } from "../contact-dnd.ts";
import { attachmentInputSchema, channelSchema } from "./channels.ts";
import { headerSafeText, outgoingEmailFields } from "./email-compose.ts";

export {
  CONTACT_DND_FIELDS,
  dndBlockingField,
  type ContactDndField,
  type ContactDndState,
} from "../contact-dnd.ts";

export const contactDndFieldSchema = z.enum(CONTACT_DND_FIELDS);

/**
 * How a channel can be used for the next reply:
 * - `open`: reply in the open conversation on that channel.
 * - `new`: no open conversation; email starts a new thread from the
 *   workspace's default mailbox.
 * - `closed`: only closed conversations; that channel can't start one.
 */
export const REPLY_CHANNEL_STATUSES = ["open", "new", "closed"] as const;
export const replyChannelStatusSchema = z.enum(REPLY_CHANNEL_STATUSES);
export type ReplyChannelStatus = z.infer<typeof replyChannelStatusSchema>;

export const replyChannelOptionSchema = z.object({
  channel: channelSchema,
  status: replyChannelStatusSchema,
  /** The open conversation a reply goes into; null for `new` and `closed`. */
  conversation: conversationSummarySchema.nullable(),
  /** The contact's address on this channel (email or phone), when known. */
  address: z.string().nullable(),
  /** When the contact last wrote on this channel; null if they never did. */
  lastInboundAt: z.string().nullable(),
  /** The DND switch that blocks replies here, or null. */
  blockedBy: contactDndFieldSchema.nullable(),
});
export type ReplyChannelOption = z.infer<typeof replyChannelOptionSchema>;

export const contactReplyChannelsSchema = z.object({
  options: z.array(replyChannelOptionSchema),
  /** The channel the contact used most recently; the default choice. */
  defaultChannel: channelSchema.nullable(),
});
export type ContactReplyChannels = z.infer<typeof contactReplyChannelsSchema>;

export const EMAIL_SUBJECT_MAX_LENGTH = 300;

export const startEmailConversationInputSchema = z
  .object({
    contactId: z.string().uuid(),
    subject: headerSafeText(EMAIL_SUBJECT_MAX_LENGTH).min(1),
    /** Plain text; with `bodyHtml` the server writes the text version itself. */
    body: z.string().trim().max(MESSAGE_MAX_LENGTH).default(""),
    attachments: z.array(attachmentInputSchema).max(5).optional(),
    ...outgoingEmailFields,
  })
  .refine(
    (input) => input.body !== "" || (input.bodyHtml ?? "").trim() !== "",
    { error: "Write a message.", path: ["body"] },
  );
export type StartEmailConversationInput = z.infer<
  typeof startEmailConversationInputSchema
>;
