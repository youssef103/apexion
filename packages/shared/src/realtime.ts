import * as z from "zod";
import {
  conversationSchema,
  conversationSummarySchema,
  messageMemberSchema,
  messageSchema,
} from "./schemas/conversation.ts";
import { sourceSchema } from "./schemas/source.ts";
import { crmBulkJobSchema } from "./schemas/crm-opportunities.ts";
import {
  workflowStatusSchema,
  workflowSummarySchema,
} from "./schemas/workflows.ts";

export const REALTIME_PARTIES = {
  conversation: "conversation",
  workspace: "workspace",
} as const;
export type RealtimeParty =
  (typeof REALTIME_PARTIES)[keyof typeof REALTIME_PARTIES];

export const REALTIME_TOKEN_AUDIENCE = "realtime";
export const REALTIME_TOKEN_TTL_SECONDS = 60;

/**
 * Claims of the short-lived token that opens a socket. The Worker trusts only
 * these: it has no database access and never sees Neon Auth tokens.
 */
export const realtimeTokenClaimsSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("owner"),
    workspaceId: z.string(),
    memberId: z.string(),
    /** Present when the owner may join this conversation's room; checked by `ownerProcedure`. */
    conversationId: z.string().optional(),
  }),
  z.object({
    role: z.literal("visitor"),
    workspaceId: z.string(),
    visitorId: z.string(),
    conversationId: z.string(),
  }),
]);
export type RealtimeTokenClaims = z.infer<typeof realtimeTokenClaimsSchema>;

export const typingRoleSchema = z.enum(["visitor", "owner"]);
export type TypingRole = z.infer<typeof typingRoleSchema>;

/**
 * Agent replies stream as chunks, batched every 50–100 ms. A completed reply
 * is saved and published as `message.created` with the same id, then `done`;
 * a discarded one only gets `done`.
 */
export const agentChunkEventSchema = z.object({
  type: z.literal("agent.chunk"),
  conversationId: z.string(),
  messageId: z.string(),
  seq: z.number().int().nonnegative(),
  /** The whole reply so far, so a client that joins mid-stream can show it. */
  text: z.string(),
});
export const agentDoneEventSchema = z.object({
  type: z.literal("agent.done"),
  conversationId: z.string(),
  messageId: z.string(),
});

/**
 * The visitor's message asked about booking, so the widget offers its
 * appointment card. Transient: published once after the agent's reply, never
 * saved or replayed; the owner's room receives it and ignores it.
 */
export const bookingOfferedEventSchema = z.object({
  type: z.literal("booking.offered"),
  conversationId: z.string(),
});

/** Events delivered in a conversation room, to the visitor and any owner viewing it. */
export const conversationEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message.created"),
    conversationId: z.string(),
    message: messageSchema,
  }),
  bookingOfferedEventSchema,
  z.object({
    type: z.literal("conversation.updated"),
    conversation: conversationSchema,
  }),
  z.object({
    type: z.literal("typing"),
    conversationId: z.string(),
    role: typingRoleSchema,
    typing: z.boolean(),
  }),
  agentChunkEventSchema,
  agentDoneEventSchema,
]);
export type ConversationEvent = z.infer<typeof conversationEventSchema>;

/** Events delivered in a workspace room, to the owner only. */
export const workspaceEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("conversation.upserted"),
    summary: conversationSummarySchema,
  }),
  z.object({
    /** A visitor message; the dashboard notifies for waiting and human conversations (D-6). */
    type: z.literal("visitor.message"),
    summary: conversationSummarySchema,
    message: messageSchema,
  }),
  z.object({
    /**
     * A signal only: rows stay behind the per-member oRPC API. The workspace
     * room is shared by every member, so payloads must not carry recipient
     * ids or event details.
     */
    type: z.literal("notification.created"),
  }),
  z.object({
    /** A source was added, or its status or content changed. */
    type: z.literal("source.updated"),
    source: sourceSchema,
  }),
  z.object({
    type: z.literal("source.deleted"),
    sourceId: z.string(),
  }),
  z.object({
    /** The knowledge base changed what the agent can answer from. */
    type: z.literal("knowledge.updated"),
    suggestedQuestions: z.array(z.string()),
    hasKnowledge: z.boolean(),
  }),
  z.object({
    type: z.literal("job.updated"),
    job: crmBulkJobSchema,
  }),
  /** An internal comment, shown only in the members' details panel. */
  z.object({
    type: z.literal("comment.added"),
    conversationId: z.string(),
    comment: z
      .object({
        id: z.string(),
        author: z.literal("internal"),
        body: z.string(),
        member: messageMemberSchema,
        createdAt: z.string(),
      })
      .optional(),
  }),
  /** A channel reply was saved but the provider refused it; show the owner why. */
  z.object({
    type: z.literal("delivery.failed"),
    conversationId: z.string(),
    messageId: z.string(),
    error: z.string(),
  }),
  // Workflow events below are owner-only workspace-room events. They are
  // ephemeral UI notifications; Postgres remains the source of truth.
  z.object({
    type: z.literal("workflow.upserted"),
    workflow: workflowSummarySchema,
    revision: z.number().int(),
  }),
  z.object({
    type: z.literal("workflow.deleted"),
    workflowId: z.string(),
  }),
  z.object({
    type: z.literal("workflow.status"),
    workflowId: z.string(),
    status: workflowStatusSchema,
    revision: z.number().int(),
  }),
  z.object({
    // A step of some run finished or changed; open builders re-read run status.
    type: z.literal("workflow.step.updated"),
    workflowId: z.string(),
  }),
  z.object({
    type: z.literal("workflow.run.updated"),
    workflowId: z.string(),
    totalEnrolled: z.number().int(),
    activeEnrolled: z.number().int(),
  }),
  z.object({
    type: z.literal("workflow.presence"),
    workflowId: z.string(),
    member: z.object({ id: z.string(), name: z.string() }),
    focused: z
      .object({ nodeId: z.string(), kind: z.string(), name: z.string() })
      .nullable(),
    at: z.string(),
  }),
  z.object({
    type: z.literal("workflow.presence.left"),
    workflowId: z.string(),
    memberId: z.string(),
  }),
]);
export type WorkspaceEvent = z.infer<typeof workspaceEventSchema>;

/** The only thing clients may send. Everything persistent goes through oRPC. */
export const clientMessageSchema = z.object({
  type: z.literal("typing"),
  typing: z.boolean(),
});
export type ClientMessage = z.infer<typeof clientMessageSchema>;

/**
 * Next.js publishes by POSTing one event as JSON to
 * `${REALTIME_URL}/parties/{party}/{room}` with
 * `Authorization: Bearer ${REALTIME_PUBLISH_SECRET}`. Rooms are named by id:
 * the conversation id for `conversation`, the workspace id for `workspace`.
 */
export const REALTIME_PUBLISH_PATH_PREFIX = "parties";

export const realtimeTokenSchema = z.object({ token: z.string() });
export type RealtimeToken = z.infer<typeof realtimeTokenSchema>;
