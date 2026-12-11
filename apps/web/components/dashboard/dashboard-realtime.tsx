"use client";

import {
  type ConversationState,
  type ConversationSummary,
  type Message,
  REALTIME_PARTIES,
  type WorkspaceEvent,
  workspaceEventSchema,
} from "@systemcraft/shared";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
} from "react";
import {
  appendMessage,
  conversationKey,
  conversationListOptions,
  inboxKey,
  receiveDeliveryFailure,
  receiveSummary,
  visitorLabel,
} from "@/features/inbox/realtime";
import {
  knowledgeKey,
  receiveKnowledgeState,
  receiveSource,
  removeSource,
} from "@/features/knowledge/realtime";
import { client, orpc } from "@/lib/orpc/client";
import { showNotification } from "@/lib/realtime/notifications";
import {
  playNotificationSound,
  unlockSoundOnGesture,
} from "@/lib/realtime/sound";
import { useTitleBadge } from "@/lib/realtime/title-badge";
import {
  type RealtimeStatus,
  realtimeEnabled,
  useRealtimeRoom,
} from "@/lib/realtime/use-realtime-room";
import { inboxRoute } from "@/lib/routes";

const WorkspaceStatusContext = createContext<RealtimeStatus>("disabled");

/** The dashboard's workspace connection, for showing when it's reconnecting. */
export function useWorkspaceRealtimeStatus(): RealtimeStatus {
  return useContext(WorkspaceStatusContext);
}

/** PRD D-6: only conversations waiting for or handled by a person notify. */
function notifiesOwner(state: ConversationState): boolean {
  switch (state) {
    case "waiting":
    case "human":
      return true;
    case "ai":
    case "closed":
      return false;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled state: ${String(unhandled)}`);
    }
  }
}

function notificationBody(message: Message): string {
  const body = message.author === "system" ? "" : message.body;
  return body.length > 140 ? `${body.slice(0, 139)}…` : body;
}

/** Linked-conversation views on open contact pages follow the same workspace events. */
function invalidateContactConversations(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({
    queryKey: orpc.crm.listContactConversations.key(),
  });
  void queryClient.invalidateQueries({
    queryKey: orpc.crm.getLinkedConversation.key(),
  });
  void queryClient.invalidateQueries({
    queryKey: orpc.crm.getContact.key(),
  });
}

/**
 * Mounted once for the whole dashboard: keeps the inbox cache live from the
 * workspace room, badges the tab and notifies about visitor messages.
 */
export function DashboardRealtime({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const params = useParams<{ conversationId?: string }>();
  const openId = params.conversationId;
  const workspaceId = useQuery(orpc.owner.getCurrent.queryOptions()).data
    ?.workspace.id;
  const conversations = useQuery(
    conversationListOptions(queryClient, {
      refetchInterval: realtimeEnabled ? false : 10_000,
    }),
  ).data?.conversations;

  const unread =
    conversations?.filter(
      (conversation) =>
        conversation.unread && notifiesOwner(conversation.state),
    ).length ?? 0;
  useTitleBadge(unread);

  useEffect(() => {
    unlockSoundOnGesture();
  }, []);

  const getToken = useCallback(async () => {
    const { token } = await client.realtime.getToken({});
    return token;
  }, []);

  function notify(summary: ConversationSummary, message: Message) {
    if (!notifiesOwner(summary.state)) return;
    const hidden = document.visibilityState !== "visible";
    if (hidden || openId !== summary.id) playNotificationSound();
    if (!hidden) return;
    showNotification({
      title: `New message from ${visitorLabel(summary.visitor)}`,
      body: notificationBody(message),
      tag: summary.id,
      onClick: () => router.push(inboxRoute({ conversationId: summary.id })),
    });
  }

  function onEvent(event: WorkspaceEvent) {
    switch (event.type) {
      case "conversation.upserted":
        receiveSummary(queryClient, event.summary);
        invalidateContactConversations(queryClient);
        return;
      case "visitor.message":
        appendMessage(queryClient, event.message);
        receiveSummary(queryClient, event.summary);
        invalidateContactConversations(queryClient);
        notify(event.summary, event.message);
        return;
      case "source.updated":
        receiveSource(queryClient, event.source);
        return;
      case "source.deleted":
        removeSource(queryClient, event.sourceId);
        return;
      case "knowledge.updated":
        receiveKnowledgeState(queryClient, {
          suggestedQuestions: event.suggestedQuestions,
          hasKnowledge: event.hasKnowledge,
        });
        return;
      case "comment.added":
        void queryClient.invalidateQueries({
          queryKey: conversationKey(event.conversationId),
        });
        invalidateContactConversations(queryClient);
        return;
      case "delivery.failed":
        receiveDeliveryFailure(queryClient, event);
        return;
      case "job.updated":
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listBulkJobs.key(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.getBulkJob.key({ input: { id: event.job.id } }),
        });
        return;
      case "workflow.upserted": {
        window.dispatchEvent(
          new CustomEvent("systemcraft:workflow-updated", {
            detail: { workflowId: event.workflow.id, revision: event.revision },
          }),
        );
        const key = orpc.workflows.key();
        const listKey = orpc.workflows.list.key();
        for (const entry of queryClient.getQueriesData({ queryKey: listKey })) {
          const current = entry[1] as
            { items: Array<{ id: string }>; total: number } | undefined;
          if (!current || !Array.isArray(current.items)) continue;
          const exists = current.items.some(
            (item) => item.id === event.workflow.id,
          );
          queryClient.setQueryData(entry[0], {
            ...current,
            items: exists
              ? current.items.map((item) =>
                  item.id === event.workflow.id ? event.workflow : item,
                )
              : [event.workflow, ...current.items],
          });
        }
        void queryClient.invalidateQueries({ queryKey: [...key, "overview"] });
        void queryClient.invalidateQueries({
          queryKey: [...key, "enrollments"],
        });
        return;
      }
      case "workflow.deleted":
        void queryClient.invalidateQueries({
          queryKey: orpc.workflows.list.key(),
        });
        void queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
        return;
      case "workflow.step.updated":
        void queryClient.invalidateQueries({
          queryKey: orpc.workflows.runStatus.key({
            input: { workflowId: event.workflowId },
          }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.workflows.stepStats.key({
            input: { workflowId: event.workflowId },
          }),
        });
        return;
      case "workflow.status":
      case "workflow.run.updated":
        void queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
        return;
      case "workflow.presence":
      case "workflow.presence.left":
        window.dispatchEvent(
          new CustomEvent("systemcraft:workflow-presence", { detail: event }),
        );
        return;
      case "notification.created":
        void queryClient.invalidateQueries({
          queryKey: orpc.notifications.key(),
        });
        return;
      default: {
        const unhandled: never = event;
        throw new Error(`Unhandled event: ${JSON.stringify(unhandled)}`);
      }
    }
  }

  const { status } = useRealtimeRoom({
    party: REALTIME_PARTIES.workspace,
    room: workspaceId,
    getToken,
    schema: workspaceEventSchema,
    onEvent,
    onOpen: () => {
      void queryClient.invalidateQueries({ queryKey: inboxKey() });
      void queryClient.invalidateQueries({ queryKey: knowledgeKey() });
      void queryClient.invalidateQueries({
        queryKey: orpc.notifications.key(),
      });
    },
  });

  return (
    <WorkspaceStatusContext value={status}>{children}</WorkspaceStatusContext>
  );
}
