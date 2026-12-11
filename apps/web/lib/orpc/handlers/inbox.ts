import "server-only";
import {
  appendConversationMessage,
  getConversation,
  getConversationSummary,
  getWorkspaceFeatures,
  listAgentTurns,
  listConversations,
  listReplySources,
  markConversationRead,
  readActiveContactFull,
  transitionConversation,
  type AgentTurnRecord,
  type MessageDraft,
  type MessageRecord,
  type StoredEmailDetails,
  type TransitionResult,
  isConversationMailboxDisconnected,
} from "@systemcraft/db";
import {
  allowedFromStates,
  ConversationConflictError,
  ConversationNotFoundError,
  nextState,
  notificationKeys,
  RETRIEVAL_CONTEXT_SIMILARITY,
  RETRIEVAL_MIN_SIMILARITY,
  type AgentTurnSummary,
  type ConversationDetail,
  type ConversationState,
  type MemberAction,
  ConversationReadOnlyError,
  ContactDndBlockedError,
  channelSchema,
  dndBlockingField,
  type AttachmentInput,
} from "@systemcraft/shared";
import { after } from "next/server";

function actorSnapshot(context: {
  membershipId: string | null;
  user: { id: string };
  member: { name: string };
}): { actorUserId: string; actorName: string } | Record<string, never> {
  if (context.membershipId) return {};
  return { actorUserId: context.user.id, actorName: context.member.name };
}

import { deliverSavedMessages } from "@/lib/channels/deliver";
import { isAttachmentKey } from "@/platform/storage/attachments";
import { assertChannelFeature, assertFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";
import {
  toConversationDetail,
  toConversationSummary,
} from "./conversation-mappers";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { notifyWorkspace } from "./notifications";
import {
  composeOutgoingEmail,
  storedEmailDetails,
} from "./outgoing-email-compose";
import { resolveOutgoingEmail } from "./outgoing-email-merge";
import { loadReplyMergeContext } from "./outgoing-email-merge-context";
import { publishSavedChange } from "./realtime";

const MAX_REPLY_ATTEMPTS = 3;

function failure(result: Extract<TransitionResult, { ok: false }>): Error {
  return result.state === null
    ? new ConversationNotFoundError()
    : new ConversationConflictError({ data: { state: result.state } });
}

export async function loadConversationDetail(
  workspaceId: string,
  conversationId: string,
  before?: string,
): Promise<ConversationDetail> {
  const record = await getConversation(workspaceId, conversationId, before);
  if (!record) {
    throw new ConversationNotFoundError();
  }
  const idsBy = (author: MessageRecord["author"]) =>
    record.messages
      .filter((message) => message.author === author)
      .map((message) => message.id);
  const [sources, turns] = await Promise.all([
    listReplySources(workspaceId, idsBy("agent")),
    listAgentTurns(workspaceId, idsBy("visitor")),
  ]);
  return {
    ...toConversationDetail(record),
    agentSources: Object.fromEntries(sources),
    agentTurns: Object.fromEntries(
      [...turns].map(([messageId, turn]) => [messageId, toAgentTurn(turn)]),
    ),
  };
}

/**
 * The agent answers from every chunk at or above the context threshold once
 * the best one reaches the match threshold (`retrieveKnowledge`), and only an
 * answered turn used them.
 */
function toAgentTurn(turn: AgentTurnRecord): AgentTurnSummary {
  const best = turn.matches[0]?.score ?? 0;
  const answered =
    turn.outcome === "answered" && best >= RETRIEVAL_MIN_SIMILARITY;
  return {
    classification: turn.classification,
    outcome: turn.outcome,
    handoffReason: turn.handoffReason,
    matches: turn.matches.map((match) => ({
      ...match,
      used: answered && match.score >= RETRIEVAL_CONTEXT_SIMILARITY,
    })),
    citations: turn.citations,
    classifierModel: turn.classifierModel,
    model: turn.model,
    tokensIn: turn.tokensIn,
    tokensOut: turn.tokensOut,
    latencyMs: turn.latencyMs,
    firstTokenMs: turn.firstTokenMs,
    error: turn.error,
    createdAt: turn.createdAt,
  };
}

/** Reloads the saved conversation, publishes the change, and returns it. */
async function loadAndPublish(
  workspaceId: string,
  conversationId: string,
  change: { messageIds: readonly string[]; stateChanged: boolean },
): Promise<ConversationDetail> {
  const detail = await loadConversationDetail(workspaceId, conversationId);
  await publishSavedChange({
    workspaceId,
    conversationId,
    messageIds: change.messageIds,
    stateChanged: change.stateChanged,
    summary: detail,
  });
  return detail;
}

/** The guard and target of a member action whose target doesn't depend on the current state. */
function transitionFor(action: Exclude<MemberAction, "reply">): {
  fromStates: ConversationState[];
  toState: ConversationState;
} {
  const fromStates = allowedFromStates(action);
  const targets = new Set(fromStates.map((state) => nextState(state, action)));
  const [toState] = targets;
  if (targets.size !== 1 || !toState) {
    throw new Error(`Action ${action} has no single target state`);
  }
  return { fromStates, toState };
}

async function applyAction(
  workspaceId: string,
  conversationId: string,
  action: Exclude<MemberAction, "reply">,
  messages: MessageDraft[],
): Promise<ConversationDetail> {
  const result = await transitionConversation(workspaceId, conversationId, {
    ...transitionFor(action),
    messages,
  });
  if (!result.ok) {
    throw failure(result);
  }
  if (action === "close") {
    await notifyWorkspace(workspaceId, {
      type: "conversation_closed",
      ...notificationKeys("conversation_closed"),
      params: { conversationId },
      entityType: "conversation",
      entityId: conversationId,
    });
  }
  return loadAndPublish(workspaceId, conversationId, {
    messageIds: result.messageIds,
    stateChanged: true,
  });
}

export const list = ownerProcedure.inbox.list.handler(async ({ context }) => {
  assertFeature(context.workspaceFeatures, "inbox");
  const conversations = await listConversations(context.workspaceId);
  return { conversations: conversations.map(toConversationSummary) };
});

export const get = ownerProcedure.inbox.get.handler(({ context, input }) => {
  assertFeature(context.workspaceFeatures, "inbox");
  return loadConversationDetail(context.workspaceId, input.id, input.before);
});

/** Who is replying: the signed-in member of the workspace. */
export type ReplyActor = {
  workspaceId: string;
  membershipId: string | null;
  user: { id: string };
  member: { name: string };
};

/**
 * Refuses a reply when the conversation's channel is switched off, or when its
 * contact has Do Not Disturb on for that channel (inbound still arrives then).
 */
export async function assertReplyAllowed(
  workspaceId: string,
  conversationId: string,
): Promise<void> {
  const summary = await getConversationSummary(workspaceId, conversationId);
  if (!summary) return;
  const channel = channelSchema.catch("widget").parse(summary.visitor.channel);
  // A switched-off channel takes nothing in, so it sends nothing out either.
  if (channel !== "widget") {
    assertChannelFeature(await getWorkspaceFeatures(workspaceId), channel);
  }
  if (!summary.crmContactId) return;
  const contact = await readActiveContactFull(
    workspaceId,
    summary.crmContactId,
  );
  if (!contact) return;
  const field = dndBlockingField(contact, channel);
  if (field) throw new ContactDndBlockedError({ data: { field, channel } });
}

// Replying takes over: from ai or waiting it's one guarded update that also
// records the takeover; in human it only appends. A concurrent change between
// the two guards is retried against the new state.
export async function replyAsMember(
  actor: ReplyActor,
  conversationId: string,
  input: {
    body: string;
    attachments?: AttachmentInput[] | undefined;
    email?: StoredEmailDetails | undefined;
  },
): Promise<ConversationDetail> {
  const { workspaceId } = actor;
  if (await isConversationMailboxDisconnected(workspaceId, conversationId)) {
    throw new ConversationReadOnlyError();
  }
  await assertReplyAllowed(workspaceId, conversationId);
  for (const attachment of input.attachments ?? []) {
    if (!isAttachmentKey(workspaceId, attachment.key)) {
      throw new Error("Attachment does not belong to this workspace");
    }
  }
  const member: MessageDraft = {
    author: "member",
    body: input.body,
    memberId: actor.membershipId,
    ...actorSnapshot(actor),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    ...(input.email ? { email: input.email } : {}),
  };
  const takeOver = transitionFor("take_over");

  async function finish(messageIds: readonly string[], stateChanged: boolean) {
    const detail = await loadAndPublish(workspaceId, conversationId, {
      messageIds,
      stateChanged,
    });
    after(deliverSavedMessages(workspaceId, messageIds));
    return detail;
  }

  for (let attempt = 0; attempt < MAX_REPLY_ATTEMPTS; attempt++) {
    const takenOver = await transitionConversation(
      workspaceId,
      conversationId,
      {
        ...takeOver,
        messages: [{ author: "system", event: { kind: "taken_over" } }, member],
      },
    );
    if (takenOver.ok) {
      return finish(takenOver.messageIds, true);
    }
    if (takenOver.state === null || !nextState(takenOver.state, "reply")) {
      throw failure(takenOver);
    }

    const appended = await transitionConversation(workspaceId, conversationId, {
      fromStates: ["human"],
      toState: "human",
      messages: [member],
    });
    if (appended.ok) {
      return finish(appended.messageIds, false);
    }
    if (appended.state === null || !nextState(appended.state, "reply")) {
      throw failure(appended);
    }
  }
  throw new Error(`Reply to conversation ${conversationId} kept conflicting`);
}

export const reply = ownerProcedure.inbox.reply.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    // Merge tokens are filled here, never in the browser. Email replies also
    // get their HTML sanitized here; other channels send plain text.
    const loaded = await loadReplyMergeContext(context.workspaceId, input.id);
    if (!loaded) {
      return replyAsMember(context, input.id, {
        body: input.body,
        attachments: input.attachments,
      });
    }
    if (!loaded.isEmail) {
      return replyAsMember(context, input.id, {
        body: resolveOutgoingEmail({ body: input.body }, loaded.merge).body,
        attachments: input.attachments,
      });
    }
    const composed = composeOutgoingEmail(
      {
        body: input.body,
        bodyHtml: input.bodyHtml,
        cc: input.cc,
        bcc: input.bcc,
        fromName: input.fromName,
      },
      loaded.merge,
      loaded.to,
    );
    return replyAsMember(context, input.id, {
      body: composed.body || input.body,
      attachments: input.attachments,
      email: storedEmailDetails(composed),
    });
  },
);

// Internal comments are member-only: they are not delivered to the visitor,
// a connected channel, or the conversation room the visitor listens to.
export const comment = ownerProcedure.inbox.comment.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    const messageIds = await appendConversationMessage(
      context.workspaceId,
      input.id,
      [
        {
          author: "internal",
          body: input.body,
          memberId: context.membershipId,
          ...actorSnapshot(context),
        },
      ],
    );
    if (!messageIds) throw new ConversationNotFoundError();
    const detail = await loadConversationDetail(context.workspaceId, input.id);
    const message = detail.messages.find((item) =>
      messageIds.includes(item.id),
    );
    await publishWorkspaceEvent(context.workspaceId, {
      type: "comment.added",
      conversationId: input.id,
      ...(message && message.author === "internal" ? { comment: message } : {}),
    });
    return detail;
  },
);

export const takeOver = ownerProcedure.inbox.takeOver.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    return applyAction(context.workspaceId, input.id, "take_over", [
      { author: "system", event: { kind: "taken_over" } },
    ]);
  },
);

export const handBack = ownerProcedure.inbox.handBack.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    return applyAction(context.workspaceId, input.id, "hand_back", [
      { author: "system", event: { kind: "handed_back" } },
    ]);
  },
);

export const close = ownerProcedure.inbox.close.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    return applyAction(context.workspaceId, input.id, "close", [
      { author: "system", event: { kind: "closed", by: "member" } },
    ]);
  },
);

export const markRead = ownerProcedure.inbox.markRead.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "inbox");
    const marked = await markConversationRead(context.workspaceId, input.id);
    if (!marked) {
      throw new ConversationNotFoundError();
    }
    return loadAndPublish(context.workspaceId, input.id, {
      messageIds: [],
      stateChanged: false,
    });
  },
);
