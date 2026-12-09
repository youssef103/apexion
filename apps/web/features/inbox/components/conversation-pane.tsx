"use client";

import { useTranslations } from "next-intl";

import {
  type ConversationDetail,
  type ConversationSummary,
  nextState,
} from "@systemcraft/shared";
import {
  ArrowLeftIcon,
  BotIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  MessagesSquareIcon,
  PanelRightIcon,
  SearchXIcon,
  UserRoundCheckIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { Route } from "next";
import type { ReactElement, ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { loadOlderMessages } from "@/features/inbox/lib/cache";
import { ConversationComposer } from "@/features/inbox/components/channel-composer";
import { LoadingRegion } from "@/components/loading/loading-layouts";
import { ConnectionNote } from "@/features/inbox/components/connection-note";
import { useNow } from "@/features/inbox/components/inbox-clock";
import { useHydrated } from "@/features/inbox/components/use-hydrated";
import {
  useConversationActions,
  useMarkRead,
} from "@/features/inbox/components/use-inbox";
import { MessageThread } from "@/features/inbox/components/message-thread";
import { useConversationRoom } from "@/features/inbox/components/use-conversation-room";
import { VisitorAvatar } from "@/features/inbox/components/participant-avatar";
import { StateBadge } from "@/features/inbox/components/state-badge";
import { ChannelBadge } from "@/features/inbox/components/channel-badge";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  ScrollArea,
  Separator,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";

import {
  conversationLabel,
  locationLabel,
  visitorLocalTime,
} from "@/features/inbox/lib/format";

type DetailsControl = {
  open: boolean;
  toggle: () => void;
};

function ToolbarButton({
  label,
  tooltip,
  icon,
  onClick,
  disabled,
  variant = "outline",
}: {
  label: string;
  tooltip: string;
  icon: ReactElement;
  onClick: () => void;
  disabled: boolean;
  variant?: "default" | "outline";
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={variant}
            size="sm"
            onClick={onClick}
            disabled={disabled}
          />
        }
      >
        {icon}
        <span className="sr-only @lg:not-sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

function Actions({ conversation }: { conversation: ConversationSummary }) {
  const { id, state } = conversation;
  const { takeOver, handBack, close, pending } = useConversationActions(id);

  return (
    <div className="flex items-center gap-1.5">
      {nextState(state, "take_over") ? (
        <ToolbarButton
          label="Take over"
          tooltip="Reply yourself. The agent stops replying in this conversation."
          icon={<UserRoundCheckIcon />}
          variant={state === "waiting" ? "default" : "outline"}
          disabled={pending}
          onClick={() => takeOver.mutate({ id })}
        />
      ) : null}
      {nextState(state, "hand_back") ? (
        <ToolbarButton
          label="Hand to agent"
          tooltip="The agent answers the visitor's next message. It can see what you wrote."
          icon={<BotIcon />}
          disabled={pending}
          onClick={() => handBack.mutate({ id })}
        />
      ) : null}
      {nextState(state, "close") ? (
        <ToolbarButton
          label="Close"
          tooltip="End this conversation. A new message from the visitor starts a new one."
          icon={<CircleCheckIcon />}
          disabled={pending}
          onClick={() => close.mutate({ id })}
        />
      ) : null}
    </div>
  );
}

function PaneHeader({ children }: { children: ReactNode }) {
  return (
    <div className="@container flex h-14 shrink-0 items-center gap-2 border-b px-3 lg:px-4">
      {children}
    </div>
  );
}

function DetailsToggle({ details }: { details: DetailsControl }) {
  const label = details.open ? "Hide details" : "Show details";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={details.toggle}
            aria-label={label}
            aria-pressed={details.open}
          />
        }
      >
        <PanelRightIcon />
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function BackButton({ href }: { href: Route }) {
  const tA11y = useTranslations("a11y");
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      nativeButton={false}
      render={<Link href={href} scroll={false} />}
      aria-label={tA11y("backToConversations")}
    >
      <ArrowLeftIcon />
    </Button>
  );
}

function ThreadSkeleton() {
  const tA11y = useTranslations("a11y");
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 lg:px-6"
      aria-busy
      aria-label={tA11y("loadingMessages")}
    >
      <Skeleton className="h-10 w-2/3 rounded-xl" />
      <Skeleton className="ml-auto h-16 w-3/4 rounded-xl" />
      <Skeleton className="h-10 w-1/2 rounded-xl" />
    </div>
  );
}

type Room = ReturnType<typeof useConversationRoom>;

function EmptyConversation({
  backHref,
  details,
  requestedId,
  loading,
}: {
  backHref: Route | undefined;
  details: DetailsControl;
  requestedId: string | undefined;
  loading: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeader>
        {backHref ? <BackButton href={backHref} /> : null}
        <div className="ml-auto">
          <DetailsToggle details={details} />
        </div>
      </PaneHeader>
      {requestedId && loading ? (
        <ThreadSkeleton />
      ) : requestedId ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>Conversation not found</EmptyTitle>
            <EmptyDescription>
              It may have been removed, or the link is wrong.
            </EmptyDescription>
          </EmptyHeader>
          {backHref ? (
            <EmptyContent>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={backHref} />}
              >
                Back to conversations
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MessagesSquareIcon />
            </EmptyMedia>
            <EmptyTitle>No conversation selected</EmptyTitle>
            <EmptyDescription>
              Pick a conversation from the list to read it and reply.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}

function ConversationHeader({
  conversation,
  details,
  localTime,
  backHref,
  status,
}: {
  conversation: ConversationSummary;
  details: DetailsControl;
  localTime: string | null;
  backHref: Route | undefined;
  status: Room["status"];
}) {
  return (
    <PaneHeader>
      {backHref ? <BackButton href={backHref} /> : null}
      <VisitorAvatar visitorId={conversation.visitor.id} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold tracking-[-0.01em]">
            {conversationLabel(conversation)}
          </h2>
          <StateBadge state={conversation.state} />
          <ChannelBadge channel={conversation.channel} />
        </div>
        <p className="hidden truncate text-xs text-muted-foreground @md:block">
          {locationLabel(conversation.visitor.details)}
          {localTime ? ` · ${localTime} local time` : null}
        </p>
      </div>
      <ConnectionNote status={status} className="shrink-0" />
      <Actions conversation={conversation} />
      <Separator orientation="vertical" className="mx-1 h-5 self-center" />
      <DetailsToggle details={details} />
    </PaneHeader>
  );
}

function ConversationBody({
  detail,
  failed,
  onRetry,
  room,
}: {
  detail: ConversationDetail | undefined;
  failed: boolean;
  onRetry: () => void;
  room: Room;
}) {
  const hydrated = useHydrated();
  const queryClient = useQueryClient();
  const history = useMutation({
    mutationFn: ({ id, before }: { id: string; before: string }) =>
      loadOlderMessages(queryClient, id, before),
  });
  return (
    <ScrollArea className="min-h-0 flex-1">
      {!hydrated ? (
        <ThreadSkeleton />
      ) : detail ? (
        <>
          {detail.olderMessageCursor ? (
            <div className="flex justify-center px-4 pt-3">
              {history.isPending ? (
                <LoadingRegion label="Loading older messages">
                  <Skeleton className="h-8 w-36" />
                </LoadingRegion>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const before = detail.olderMessageCursor;
                    if (before) history.mutate({ id: detail.id, before });
                  }}
                >
                  {history.isError
                    ? "Retry loading older messages"
                    : "Load older messages"}
                </Button>
              )}
            </div>
          ) : null}
          <MessageThread
            conversation={detail}
            visitorTyping={room.visitorTyping}
            agentPartial={room.agentPartial}
          />
        </>
      ) : failed ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleAlertIcon />
            </EmptyMedia>
            <EmptyTitle>Couldn&apos;t load the messages</EmptyTitle>
            <EmptyDescription>
              Check your connection and try again.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ThreadSkeleton />
      )}
    </ScrollArea>
  );
}

export function ConversationPane({
  conversation,
  detail,
  loading,
  failed,
  onRetry,
  requestedId,
  backHref,
  details,
}: {
  conversation: ConversationSummary | null;
  /** The messages; missing while they load. */
  detail: ConversationDetail | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  requestedId: string | undefined;
  /** Shown on narrow screens, where the list and the conversation don't fit side by side. */
  backHref?: Route;
  details: DetailsControl;
}) {
  const now = useNow();
  useMarkRead(conversation);
  const room = useConversationRoom(conversation?.id);

  if (!conversation) {
    return (
      <EmptyConversation
        backHref={backHref}
        details={details}
        requestedId={requestedId}
        loading={loading}
      />
    );
  }

  const localTime = visitorLocalTime(
    conversation.visitor.details.timezone,
    now,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ConversationHeader
        conversation={conversation}
        details={details}
        localTime={localTime}
        backHref={backHref}
        status={room.status}
      />
      <ConversationBody
        key={`${conversation.id}-body`}
        detail={detail}
        failed={failed}
        onRetry={onRetry}
        room={room}
      />
      <ConversationComposer
        key={`${conversation.id}-composer`}
        conversation={conversation}
        onTyping={room.setTyping}
      />
    </div>
  );
}
