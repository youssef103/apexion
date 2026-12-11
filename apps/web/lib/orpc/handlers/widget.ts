import "server-only";
import {
  addVisitorMessage,
  createVisitor,
  findLatestConversation,
  getConversation,
  getPublicWidget,
  getSuggestedQuestionsForBases,
  getWidgetSettings,
  getWorkspaceFeatures,
  hasKnowledge,
  hasVisitorAttachment,
  hasVisitorConversation,
  listSourcesForBases,
  listVisitorMessages,
  markSnippetInstalled,
  recordVisit,
  requestHumanForVisitor,
  saveVisitorContactDetails,
  type VisitorWrite,
  type WidgetSettingsRecord,
} from "@systemcraft/db";
import {
  DEFAULT_GREETING,
  defaultAgentName,
  initialConversationState,
  isLocationFeatureEnabled,
  notificationKeys,
  normalizeDomain,
  normalizeLeadCaptureSettings,
  VisitorUnauthorizedError,
  type WidgetSession,
  type WidgetStartInput,
  type WidgetThread,
} from "@systemcraft/shared";
import { after } from "next/server";
import { agentTakesOver } from "@/lib/agent/activation";
import { runAgentTurn } from "@/lib/agent/run-turn";
import { assertLocationFeature } from "../feature-guard";
import { publishConversationEvent } from "@/lib/realtime/publish";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { looksLikeBookingRequest } from "@/lib/widget/booking-intent";
import { signRealtimeToken } from "@/lib/realtime/token";
import { profileImageUrl } from "@/platform/storage/public-url";
import {
  isAttachmentKey,
  isVisitorAttachmentKey,
  presignAttachmentDownload,
  presignAttachmentUpload,
  visitorAttachmentKey,
} from "@/platform/storage/attachments";
import { captureVisitorDetails, webUrlOrNull } from "@/lib/visitor/details";
import {
  isHostAllowed,
  isStoredDomain,
  resolveVisitorToken,
} from "@/lib/visitor/session";
import {
  createVisitorSecret,
  hashVisitorSecret,
  shouldRefreshVisitorToken,
  signVisitorToken,
} from "@/lib/visitor/token";
import { base, visitorProcedure } from "../procedures";
import { toConversation, toMessages } from "./conversation-mappers";
import { notifyWorkspace } from "./notifications";
import { publishSavedChange } from "./realtime";

const THREAD_MESSAGES_LIMIT = 200;

function greetingOf(settings: WidgetSettingsRecord): string {
  return settings.greeting ?? DEFAULT_GREETING;
}

async function loadSettings(
  workspaceId: string,
  widgetId: string,
): Promise<WidgetSettingsRecord> {
  const settings = await getWidgetSettings(workspaceId, widgetId);
  if (!settings) {
    throw new VisitorUnauthorizedError();
  }
  return settings;
}

/** Resolves the widget's selected knowledge bases to source ids for knowledge checks. */
async function widgetSourceIds(
  workspaceId: string,
  baseIds: readonly string[],
): Promise<string[]> {
  if (baseIds.length === 0) return [];
  const sources = await listSourcesForBases(workspaceId, [...baseIds]);
  return sources.length === 0
    ? ["00000000-0000-0000-0000-000000000000"]
    : sources.map((source) => source.id);
}

async function loadThread(
  workspaceId: string,
  visitorId: string,
): Promise<WidgetThread> {
  const [conversation, messages] = await Promise.all([
    findLatestConversation(workspaceId, visitorId),
    listVisitorMessages(workspaceId, visitorId, THREAD_MESSAGES_LIMIT),
  ]);
  return {
    conversation: conversation ? toConversation(conversation) : null,
    messages: toMessages(messages),
  };
}

async function resumeSession(
  input: WidgetStartInput,
  workspaceId: string,
  widgetId: string,
  host: string,
): Promise<WidgetSession | null> {
  if (!input.token) return null;
  const session = await resolveVisitorToken(input.token);
  if (
    !session ||
    session.claims.workspaceId !== workspaceId ||
    session.claims.widgetId !== widgetId
  ) {
    return null;
  }
  const { claims, visitor } = session;
  const recorded = await recordVisit(workspaceId, visitor.id, {
    timezone: input.details.timezone,
    language: input.details.language,
    page: webUrlOrNull(input.details.page),
    referrer: webUrlOrNull(input.details.referrer),
  });
  if (!recorded) return null;

  const token =
    claims.host === host && !shouldRefreshVisitorToken(claims)
      ? input.token
      : await signVisitorToken({
          visitorId: visitor.id,
          workspaceId,
          widgetId,
          host,
          visitorSecret: claims.visitorSecret,
        });
  return { token, visitorId: visitor.id };
}

export const getConfig = base.widget.getConfig.handler(
  async ({ input, errors }) => {
    const widget = await getPublicWidget(input.widgetId);
    if (!widget) {
      throw errors.NOT_FOUND();
    }
    const settings = await getWidgetSettings(widget.workspaceId, widget.id);
    if (!settings) {
      throw errors.NOT_FOUND();
    }
    const features = await getWorkspaceFeatures(widget.workspaceId);
    // A flagged-off agent is the existing "agent off" condition: the widget
    // works as plain live chat.
    const agentEnabled =
      isLocationFeatureEnabled(features, "agent") &&
      agentTakesOver(
        settings,
        await hasKnowledge(
          widget.workspaceId,
          await widgetSourceIds(widget.workspaceId, widget.knowledgeBaseIds),
        ),
      );
    return {
      workspaceId: widget.workspaceId,
      widgetId: widget.id,
      features: {
        ...features,
        // The widget closes itself when `inbox` is off, so a switched-off chat
        // widget (or inbox) reads as off here and visitors see no launcher.
        inbox: isLocationFeatureEnabled(features, "chatWidget"),
        agentHandoff: isLocationFeatureEnabled(features, "agentHandoff"),
      },
      agentEnabled,
      agentName: settings.agentName ?? defaultAgentName(settings.workspaceName),
      agentAvatarUrl: settings.agentAvatarKey
        ? profileImageUrl(settings.agentAvatarKey)
        : null,
      color: settings.color,
      position: settings.position,
      greeting: greetingOf(settings),
      suggestedQuestions: agentEnabled
        ? await getSuggestedQuestionsForBases(
            widget.workspaceId,
            widget.knowledgeBaseIds,
          )
        : [],
      leadCapture: normalizeLeadCaptureSettings(settings.leadCapture),
    };
  },
);

// Public: `widgetId` picks the widget, its workspace and the allowed domains.
// Existing visitors are resumed from their token, which is scoped to the widget.
export const start = base.widget.start.handler(
  async ({ context, input, errors }) => {
    const widget = await getPublicWidget(input.widgetId);
    if (!widget) {
      throw errors.NOT_FOUND();
    }
    const workspaceId = widget.workspaceId;
    // A workspace with the inbox off accepts no new conversations.
    assertLocationFeature(
      await getWorkspaceFeatures(workspaceId),
      "chatWidget",
    );
    const host = normalizeDomain(input.host);
    if (!isHostAllowed(host, widget.allowedDomains)) {
      throw errors.DOMAIN_NOT_ALLOWED();
    }

    let session = await resumeSession(input, workspaceId, widget.id, host);
    if (!session) {
      const visitorSecret = createVisitorSecret();
      const visitor = await createVisitor(workspaceId, {
        widgetId: widget.id,
        tokenHash: hashVisitorSecret(visitorSecret),
        details: captureVisitorDetails(context.headers, input.details),
      });
      const token = await signVisitorToken({
        visitorId: visitor.id,
        workspaceId,
        widgetId: widget.id,
        host,
        visitorSecret,
      });
      session = { token, visitorId: visitor.id };
    }

    // Local testing on a development host shouldn't tick the setup checklist.
    if (
      !widget.snippetInstalledAt &&
      isStoredDomain(host, widget.allowedDomains)
    ) {
      await markSnippetInstalled(widget.id);
    }
    return session;
  },
);

export const getThread = visitorProcedure.widget.getThread.handler(
  ({ context }) => {
    // Inbox off: chat is disabled; existing tokens can't read conversations.
    assertLocationFeature(context.workspaceFeatures, "chatWidget");
    return loadThread(context.workspaceId, context.visitor.id);
  },
);

async function publishVisitorWrite(
  workspaceId: string,
  write: VisitorWrite,
): Promise<void> {
  if (!write.changed && write.messageIds.length === 0) return;
  await publishSavedChange({
    workspaceId,
    conversationId: write.conversationId,
    messageIds: write.messageIds,
    stateChanged: write.changed,
  });
}

export const sendMessage = visitorProcedure.widget.sendMessage.handler(
  async ({ context, input, errors }) => {
    const { workspaceId } = context;
    assertLocationFeature(context.workspaceFeatures, "chatWidget");
    const foreignKey = (input.attachments ?? []).find(
      (attachment) =>
        !isVisitorAttachmentKey(
          workspaceId,
          context.visitor.id,
          attachment.key,
        ),
    );
    if (foreignKey) throw errors.VISITOR_UNAUTHORIZED();
    const settings = await loadSettings(workspaceId, context.widgetId);
    const agentEnabled =
      isLocationFeatureEnabled(context.workspaceFeatures, "agent") &&
      agentTakesOver(
        settings,
        await hasKnowledge(
          workspaceId,
          await widgetSourceIds(workspaceId, settings.knowledgeBaseIds),
        ),
      );
    const initialState = initialConversationState(agentEnabled);
    const write = await addVisitorMessage(workspaceId, context.visitor.id, {
      body: input.body,
      newConversation: {
        ...initialState,
        greeting: greetingOf(settings),
      },
      ...(input.contact ? { contact: input.contact } : {}),
      ...(input.attachments?.length
        ? { attachments: [...input.attachments] }
        : {}),
    });
    const { visitorMessageId } = write;
    // Started now rather than after the response, so classification overlaps
    // with publishing; `after` keeps the function alive until it settles.
    if (visitorMessageId) {
      const turn = runAgentTurn({
        workspaceId,
        conversationId: write.conversationId,
        visitorMessageId,
      });
      // The booking card is agent-on-request: a visitor message that reads as
      // a booking request gets the card offered once the agent has replied.
      // Text-only heuristic; it never changes the conversation or the reply.
      // Offered only while the appointments feature is on.
      const offerBooking =
        context.workspaceFeatures.appointments &&
        looksLikeBookingRequest(input.body)
          ? turn
              .then((replyId) =>
                replyId
                  ? publishConversationEvent(write.conversationId, {
                      type: "booking.offered",
                      conversationId: write.conversationId,
                    })
                  : false,
              )
              .catch(() => false)
          : false;
      after(Promise.allSettled([turn, offerBooking]));
    }
    await publishVisitorWrite(workspaceId, write);
    if (write.changed) {
      if (initialState.state === "waiting") {
        await notifyWorkspace(workspaceId, {
          type: "handoff",
          ...notificationKeys("handoff"),
          params: { conversationId: write.conversationId },
          entityType: "conversation",
          entityId: write.conversationId,
        });
      }
    } else {
      const conversation = await getConversation(
        workspaceId,
        write.conversationId,
      );
      if (
        conversation &&
        (conversation.state === "waiting" || conversation.state === "human")
      ) {
        await notifyWorkspace(workspaceId, {
          type: "visitor_message",
          ...notificationKeys("visitor_message"),
          params: { conversationId: write.conversationId },
          entityType: "conversation",
          entityId: write.conversationId,
        });
      }
    }
    await dispatchWorkflowTriggers({
      workspaceId,
      triggerKind: "visitorMessage",
      contactKey: context.visitor.id,
      contact: {
        ...(input.contact ?? {}),
        visitorId: context.visitor.id,
      },
      data: {
        messageBody: input.body,
        conversationId: write.conversationId,
        visitorMessageId: write.visitorMessageId ?? "",
      },
    });
    return loadThread(context.workspaceId, context.visitor.id);
  },
);

export const submitLead = visitorProcedure.widget.submitLead.handler(
  async ({ context, input, errors }) => {
    const { workspaceId, visitor } = context;
    assertLocationFeature(context.workspaceFeatures, "chatWidget");
    const settings = await loadSettings(workspaceId, context.widgetId);
    const leadCapture = normalizeLeadCaptureSettings(settings.leadCapture);
    if (!leadCapture.enabled) throw errors.VISITOR_UNAUTHORIZED();

    const saved = await saveVisitorContactDetails(workspaceId, visitor.id, {
      name: input.name,
      email: input.email,
      phone: input.phone,
    });
    if (!saved) throw errors.NOT_FOUND();

    await dispatchWorkflowTriggers({
      workspaceId,
      triggerKind: "leadCaptured",
      contactKey: visitor.id,
      contact: {
        name: input.name,
        email: input.email,
        phone: input.phone ?? "",
        companyName: input.company ?? "",
        visitorId: visitor.id,
      },
      data: { ...input, conversationId: saved, visitorId: visitor.id },
    });
    return loadThread(workspaceId, visitor.id);
  },
);

export const requestHuman = visitorProcedure.widget.requestHuman.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "chatWidget");
    // Handoff off: the agent declines instead of escalating, and the widget
    // never asks for a person.
    assertLocationFeature(context.workspaceFeatures, "agentHandoff");
    const settings = await loadSettings(context.workspaceId, context.widgetId);
    const write = await requestHumanForVisitor(
      context.workspaceId,
      context.visitor.id,
      { greeting: greetingOf(settings) },
    );
    await publishVisitorWrite(context.workspaceId, write);
    if (write.changed) {
      await notifyWorkspace(context.workspaceId, {
        type: "handoff",
        ...notificationKeys("handoff"),
        params: { conversationId: write.conversationId },
        entityType: "conversation",
        entityId: write.conversationId,
      });
    }
    return loadThread(context.workspaceId, context.visitor.id);
  },
);

/** The requested conversation if it's the visitor's own; without one, their latest. */
async function followedConversationId(
  workspaceId: string,
  visitorId: string,
  requested: string | undefined,
): Promise<string | null> {
  if (requested) {
    return (await hasVisitorConversation(workspaceId, visitorId, requested))
      ? requested
      : null;
  }
  const latest = await findLatestConversation(workspaceId, visitorId);
  return latest?.id ?? null;
}

export const createAttachmentUpload =
  visitorProcedure.widget.createAttachmentUpload.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "chatWidget");
      const key = visitorAttachmentKey(
        context.workspaceId,
        context.visitor.id,
        input.name,
      );
      if (
        !isVisitorAttachmentKey(context.workspaceId, context.visitor.id, key)
      ) {
        throw new Error("Invalid attachment key");
      }
      const upload = await presignAttachmentUpload(key, input.mime, input.size);
      return { key, ...upload };
    },
  );

export const getAttachmentUrl =
  visitorProcedure.widget.getAttachmentUrl.handler(
    async ({ context, input, errors }) => {
      assertLocationFeature(context.workspaceFeatures, "chatWidget");
      if (!isAttachmentKey(context.workspaceId, input.key)) {
        throw errors.VISITOR_UNAUTHORIZED();
      }
      if (
        !(await hasVisitorAttachment(
          context.workspaceId,
          context.visitor.id,
          input.key,
        ))
      ) {
        throw errors.VISITOR_UNAUTHORIZED();
      }
      return { url: await presignAttachmentDownload(input.key) };
    },
  );

export const getRealtimeToken =
  visitorProcedure.widget.getRealtimeToken.handler(
    async ({ context, input, errors }) => {
      // Inbox off: chat is disabled; no realtime access for conversations.
      assertLocationFeature(context.workspaceFeatures, "chatWidget");
      const { workspaceId, visitor } = context;
      const conversationId = await followedConversationId(
        workspaceId,
        visitor.id,
        input?.conversationId,
      );
      if (!conversationId) {
        throw errors.NOT_FOUND();
      }
      return {
        token: await signRealtimeToken({
          role: "visitor",
          workspaceId,
          visitorId: visitor.id,
          conversationId,
        }),
      };
    },
  );
