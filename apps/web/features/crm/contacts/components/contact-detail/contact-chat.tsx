"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  ExternalLinkIcon,
  MessageCircleIcon,
  SendHorizonalIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  IconButton,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { Channel, ConversationDetail, CrmNote } from "@systemcraft/shared";
import {
  ChannelComposer,
  MessageThread,
  conversationLabel,
  handoffReasonLabel,
  locationLabel,
} from "@/features/inbox";
import { client, orpc } from "@/lib/orpc/client";
import { inboxRoute } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-editor";

/**
 * The center column's Conversations thread. When the contact has linked
 * conversations, the whole thread (including internal comments) is shown here,
 * starting on the channel the contact used last, with the Inbox reply box to
 * answer on any of their channels (or start an email).
 * Untitled notes remain the fallback for contacts with no channel at all.
 */
export function ContactChat({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const {
    data: { conversations },
  } = useSuspenseQuery(
    orpc.crm.listContactConversations.queryOptions({ input: { contactId } }),
  );
  const { data: replyChannels } = useQuery(
    orpc.crm.replyChannels.queryOptions({ input: { contactId } }),
  );
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [chosenChannel, setChosenChannel] = useState<Channel | null>(null);
  const defaultChannel = replyChannels?.defaultChannel ?? null;
  const defaultOption = replyChannels?.options.find(
    (option) => option.channel === defaultChannel,
  );
  const activeId =
    chosenId && conversations.some((item) => item.id === chosenId)
      ? chosenId
      : (defaultOption?.conversation?.id ??
        conversations.find((item) => item.channel === defaultChannel)?.id ??
        conversations[0]?.id ??
        null);
  const activeChannel =
    chosenChannel ??
    conversations.find((item) => item.id === activeId)?.channel ??
    null;
  const canReply = (replyChannels?.options.length ?? 0) > 0;
  const { data: detail, isLoading } = useQuery({
    ...orpc.crm.getLinkedConversation.queryOptions({
      input: { contactId, conversationId: activeId ?? "" },
    }),
    enabled: activeId !== null,
  });

  return (
    <section
      aria-label={t("conversations")}
      className="flex h-full min-h-0 flex-1 flex-col rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <MessageCircleIcon className="size-4 text-brand" aria-hidden />

          {t("conversations")}
        </h2>
        {conversations.length > 1 ? (
          <Select
            value={activeId ?? ""}
            items={conversations.map((conversation) => ({
              value: conversation.id,
              label: `${conversationLabel(conversation)} · ${formatDate(conversation.lastMessageAt)}`,
            }))}
            onValueChange={(id) => {
              setChosenId(id ?? null);
              setChosenChannel(
                conversations.find((item) => item.id === id)?.channel ?? null,
              );
            }}
          >
            <SelectTrigger
              aria-label={t("chooseConversation")}
              className="h-8 w-44 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {conversations.map((conversation) => (
                <SelectItem key={conversation.id} value={conversation.id}>
                  {conversationLabel(conversation)} ·{" "}
                  {formatDate(conversation.lastMessageAt)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
      {activeId && detail ? (
        <>
          <ConversationMeta detail={detail} />
          <LinkedThread detail={detail} />
        </>
      ) : conversations.length === 0 && canReply ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4">
          <Empty className="bg-transparent ring-0">
            <EmptyHeader>
              <EmptyTitle>{t("startAConversation")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        </div>
      ) : conversations.length > 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
          {isLoading ? (
            <LoadingRegion
              label={t("loadingConversation")}
              className="w-full p-4"
            >
              <SkeletonRows rows={4} />
            </LoadingRegion>
          ) : (
            t("conversationUnavailable")
          )}
        </div>
      ) : (
        <NotesChat contactId={contactId} />
      )}
      {canReply ? (
        <div className="border-t">
          <ChannelComposer
            contactId={contactId}
            channel={activeChannel}
            onChannelChange={(option) => {
              setChosenChannel(option.channel);
              // Show that channel's thread: the open one, else its latest.
              const shown =
                option.conversation?.id ??
                conversations.find((item) => item.channel === option.channel)
                  ?.id;
              if (shown) setChosenId(shown);
            }}
            onSent={(sent) => {
              // A new email thread becomes the one on screen.
              setChosenId(sent.id);
              setChosenChannel(sent.channel);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}

function ConversationMeta({ detail }: { detail: ConversationDetail }) {
  const t = useTranslations("crm");
  const { visitor, handoffReason } = detail;
  return (
    <div className="flex flex-col gap-1 border-b px-4 py-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">
          {conversationLabel(detail)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href={inboxRoute({ conversationId: detail.id })} />}
        >
          {t("openInInbox")}
          <ExternalLinkIcon aria-hidden />
        </Button>
      </div>
      <p className="text-muted-foreground">
        {locationLabel(visitor.details)}
        {handoffReason ? ` · ${handoffReasonLabel(handoffReason)}` : ""}
      </p>
      <p className="text-muted-foreground">
        {t("started")} {formatDate(detail.createdAt)} · Last message{" "}
        {formatDate(detail.lastMessageAt)}
        {detail.closedAt ? ` · Closed ${formatDate(detail.closedAt)}` : ""}
      </p>
      <p className="text-muted-foreground">
        Visitor: {visitor.details.language ?? "language unknown"} ·{" "}
        {visitor.details.device} ·{" "}
        {visitor.details.browser ?? "browser unknown"}
      </p>
    </div>
  );
}

function LinkedThread({ detail }: { detail: ConversationDetail }) {
  const t = useTranslations("crm");

  if (detail.messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <Empty className="bg-transparent ring-0">
          <EmptyHeader>
            <EmptyTitle>{t("noMessagesYet")}</EmptyTitle>
            <EmptyDescription>
              {t("theConversationWillAppearHereAsMessagesArrive")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <MessageThread conversation={detail} />
    </ScrollArea>
  );
}

/** Fallback for contacts with no linked conversation: untitled notes as chat. */
function NotesChat({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const {
    data: { notes },
  } = useSuspenseQuery(
    orpc.crm.listContactNotes.queryOptions({ input: { contactId } }),
  );
  const messages = notes
    .filter((note) => note.title === null)
    .slice()
    .reverse();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, 140)}px`;
  }, [body]);

  const send = useMutation({
    mutationFn: async (text: string) => {
      const [sendError] = await safe(
        client.crm.createNote({
          contactId,
          title: null,
          body: text,
          color: null,
        }),
      );
      if (sendError) throw sendError;
    },
    onSuccess: () => {
      setBody("");
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContactNotes.key(),
      });
    },
    onError: (sendError) => {
      setError(crmErrorMessage(sendError, t("couldnTSendThisMessageTryAgain")));
    },
  });

  function submit() {
    const text = body.trim();
    if (text === "" || send.isPending) return;
    send.mutate(text);
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <Empty className="bg-transparent ring-0">
            <EmptyHeader>
              <EmptyTitle>{t("startAConversation")}</EmptyTitle>
              <EmptyDescription>
                {t("messagesYouSendAreRecordedOnThisContact")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          messages.map((message: CrmNote) => (
            <article
              key={message.id}
              className="flex max-w-[85%] flex-col gap-1 self-end rounded-xl rounded-tr-sm bg-muted px-3.5 py-2.5 text-sm wrap-anywhere"
            >
              <RichTextContent html={message.body ?? ""} />
              <p className="text-[11px] text-muted-foreground">
                {message.contacts[0]?.name ?? t("you")} ·{" "}
                {formatDate(message.createdAt)}
              </p>
            </article>
          ))
        )}
        <div ref={endRef} />
      </div>
      <div className="border-t p-3">
        <div className="flex items-end gap-1.5">
          <textarea
            ref={areaRef}
            aria-label={t("message")}
            placeholder={t("typeAMessage")}
            rows={1}
            value={body}
            onChange={(event) => {
              setError(null);
              setBody(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            disabled={send.isPending}
            className="max-h-36 min-h-9 flex-1 resize-none rounded-lg bg-muted/40 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <IconButton
            label={t("sendMessage")}
            size="icon-sm"
            disabled={send.isPending || body.trim() === ""}
            onClick={submit}
          >
            <SendHorizonalIcon aria-hidden />
          </IconButton>
        </div>
        {error ? (
          <p role="alert" className="mt-1.5 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </>
  );
}
