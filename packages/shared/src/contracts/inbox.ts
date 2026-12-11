import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  conversationErrors,
  conversationReplyErrors,
  ownerErrors,
} from "../errors";
import { attachmentInputSchema } from "../schemas/channels";
import { outgoingEmailFields } from "../schemas/email-compose";
import {
  conversationDetailSchema,
  conversationSummarySchema,
  MESSAGE_MAX_LENGTH,
} from "../schemas/conversation";

export {
  conversationDetailSchema,
  conversationSummarySchema,
  type ConversationDetail,
  type ConversationSummary,
} from "../schemas/conversation";

const conversationIdInput = z.object({ id: z.string().uuid() });

function conversationAction(path: string, summary: string) {
  return oc
    .meta(
      openapi({
        method: "POST",
        path: `/conversations/{id}/${path}`,
        summary,
        tags: ["Inbox"],
      }),
    )
    .input(conversationIdInput)
    .output(conversationDetailSchema);
}

export const inboxContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/conversations",
        summary: "List the workspace's conversations",
        tags: ["Inbox"],
      }),
    )
    .output(z.object({ conversations: z.array(conversationSummarySchema) })),
  get: oc
    .errors(conversationErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/conversations/{id}",
        summary: "Get a conversation with its messages and visitor details",
        tags: ["Inbox"],
      }),
    )
    .input(conversationIdInput.extend({ before: z.uuid().optional() }))
    .output(conversationDetailSchema),
  reply: oc
    .errors(conversationReplyErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/conversations/{id}/messages",
        summary: "Reply as the owner",
        description:
          "Replying takes over: an ai or waiting conversation becomes human. On an email conversation, bodyHtml (sanitized on the server), cc, bcc (up to 10 addresses each) and fromName are also accepted; other channels ignore them.",
        tags: ["Inbox"],
      }),
    )
    .input(
      conversationIdInput.extend({
        body: z.string().trim().max(MESSAGE_MAX_LENGTH).default(""),
        attachments: z.array(attachmentInputSchema).max(5).optional(),
        ...outgoingEmailFields,
      }),
    )
    .output(conversationDetailSchema),
  comment: oc
    .errors(conversationErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/conversations/{id}/comment",
        summary: "Add an internal comment visible only to workspace members",
        description:
          "A comment never reaches the visitor: it isn't published to the conversation room or sent to a connected channel.",
        tags: ["Inbox"],
      }),
    )
    .input(conversationIdInput.extend({ body: z.string().min(1).max(20000) }))
    .output(conversationDetailSchema),
  takeOver: conversationAction("take-over", "Take over from the agent").errors(
    conversationErrors,
  ),
  handBack: conversationAction(
    "hand-back",
    "Hand a human conversation back to the agent",
  ).errors(conversationErrors),
  close: conversationAction("close", "Close a conversation").errors(
    conversationErrors,
  ),
  markRead: conversationAction("read", "Mark a conversation as read").errors(
    conversationErrors,
  ),
};
