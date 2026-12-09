"use client";

import {
  ContactDndBlockedError,
  EMAIL_SUBJECT_MAX_LENGTH,
  EmailConversationUnavailableError,
  MESSAGE_MAX_LENGTH,
  type Channel,
  type ContactDndField,
  type ConversationDetail,
  type ConversationSummary,
  type ReplyChannelOption,
} from "@systemcraft/shared";
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@systemcraft/design-system/components";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOffIcon, SendHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { channelLabel } from "@/features/inbox/components/channel-badge";
import { Composer } from "@/features/inbox/components/composer";
import { client, orpc } from "@/lib/orpc/client";

/** Everything that shows a contact's conversations or reply options. */
function useRefreshContactThreads() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [
      orpc.crm.replyChannels.key(),
      orpc.crm.listContactConversations.key(),
      orpc.crm.getLinkedConversation.key(),
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
}

/**
 * The Inbox reply box: always answers in the conversation on screen, on its
 * own channel. When the linked contact has Do Not Disturb on for that
 * channel, it explains why instead and offers to turn it off.
 */
export function ConversationComposer({
  conversation,
  onTyping,
}: {
  conversation: ConversationSummary;
  onTyping?: (typing: boolean) => void;
}) {
  const refresh = useRefreshContactThreads();
  const contactId = conversation.crmContactId ?? null;
  const { data } = useQuery({
    ...orpc.crm.replyChannels.queryOptions({
      input: { contactId: contactId ?? "" },
    }),
    enabled: contactId !== null,
  });
  const option = data?.options.find(
    (item) => item.channel === conversation.channel,
  );
  return (
    <div className="shrink-0">
      {contactId && option?.blockedBy ? (
        <DndNotice
          key="dnd"
          contactId={contactId}
          option={option}
          field={option.blockedBy}
          onLifted={refresh}
        />
      ) : (
        <Composer
          key={conversation.id}
          conversation={conversation}
          onSent={refresh}
          {...(onTyping ? { onTyping } : {})}
        />
      )}
    </div>
  );
}

/**
 * The contact page's reply box with a channel picker. It lists every channel
 * the contact can be answered on: the open conversation there, or a new
 * email. A channel blocked by Do Not Disturb shows why instead of a reply box.
 */
export function ChannelComposer({
  contactId,
  channel,
  onChannelChange,
  onSent,
}: {
  contactId: string;
  /** The chosen channel; null picks the one the contact used last. */
  channel: Channel | null;
  onChannelChange: (option: ReplyChannelOption) => void;
  onSent?: (detail: ConversationDetail) => void;
}) {
  const t = useTranslations("inbox");
  const refresh = useRefreshContactThreads();
  const { data } = useQuery(
    orpc.crm.replyChannels.queryOptions({ input: { contactId } }),
  );
  const options = data?.options ?? [];
  if (options.length === 0) return null;

  const wanted = channel ?? data?.defaultChannel;
  const selected =
    options.find((option) => option.channel === wanted) ?? options[0]!;

  function sent(detail: ConversationDetail) {
    refresh();
    onSent?.(detail);
  }

  return (
    <div className="shrink-0">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2 px-3 pt-3 lg:px-4">
        <span className="text-xs text-muted-foreground">
          {t("replyChannel.label")}
        </span>
        <Select
          value={selected.channel}
          items={options.map((option) => ({
            value: option.channel,
            label: channelLabel(option.channel),
          }))}
          onValueChange={(value) => {
            const next = options.find((option) => option.channel === value);
            if (next) onChannelChange(next);
          }}
        >
          <SelectTrigger
            aria-label={t("replyChannel.choose")}
            className="h-8 min-w-40 text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="w-auto min-w-(--anchor-width)">
            {options.map((option) => (
              <SelectItem key={option.channel} value={option.channel}>
                <span className="flex items-center gap-1.5">
                  {channelLabel(option.channel)}
                  {option.address ? (
                    <span className="text-muted-foreground">
                      {option.address}
                    </span>
                  ) : null}
                  {option.status === "new" ? (
                    <span className="text-muted-foreground">
                      · {t("replyChannel.newThread")}
                    </span>
                  ) : option.status === "closed" ? (
                    <span className="text-muted-foreground">
                      · {t("replyChannel.closed")}
                    </span>
                  ) : null}
                  {option.blockedBy ? (
                    <Badge variant="outline" className="h-4 px-1 text-[10px]">
                      {t("replyChannel.dndBadge")}
                    </Badge>
                  ) : null}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {selected.blockedBy ? (
        <DndNotice
          contactId={contactId}
          option={selected}
          field={selected.blockedBy}
          onLifted={refresh}
        />
      ) : selected.status === "open" && selected.conversation ? (
        <Composer
          key={selected.conversation.id}
          conversation={selected.conversation}
          onSent={sent}
        />
      ) : selected.status === "new" ? (
        <NewEmailComposer
          contactId={contactId}
          address={selected.address}
          onSent={sent}
        />
      ) : (
        <p className="mx-auto max-w-3xl px-3 py-4 text-sm text-muted-foreground lg:px-4">
          {t("replyChannel.closedNote", {
            channel: channelLabel(selected.channel),
          })}
        </p>
      )}
    </div>
  );
}

/** The DND switches to clear so this channel can be answered again. */
function liftedSwitches(
  field: ContactDndField,
  channel: Channel,
): { dnd?: boolean; dndEmail?: boolean; dndSms?: boolean } {
  if (field !== "dnd") return { [field]: false };
  // "All channels" also set each channel's own switch; clear this one too,
  // and leave the other channels as they were.
  if (channel === "email") return { dnd: false, dndEmail: false };
  if (channel === "sms") return { dnd: false, dndSms: false };
  return { dnd: false };
}

function DndNotice({
  contactId,
  option,
  field,
  onLifted,
}: {
  contactId: string;
  option: ReplyChannelOption;
  field: ContactDndField;
  onLifted: () => void;
}) {
  const t = useTranslations("inbox");
  const queryClient = useQueryClient();
  const setting = t(`replyChannel.dndField.${field}`);
  const label = channelLabel(option.channel);
  const lift = useMutation({
    mutationFn: () =>
      client.crm.setContactDnd({
        id: contactId,
        ...liftedSwitches(field, option.channel),
      }),
    onSuccess: () => {
      onLifted();
      void queryClient.invalidateQueries({ queryKey: orpc.crm.key() });
    },
    onError: () => toast.error(t("replyChannel.turnOffFailed")),
  });
  return (
    <div className="mx-auto max-w-3xl p-3 lg:px-4 lg:pb-4">
      <div
        role="note"
        className="flex flex-col gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm"
      >
        <p className="flex items-center gap-2 font-medium">
          <BellOffIcon className="size-4 shrink-0" aria-hidden />
          {t("replyChannel.dndTitle", { channel: label })}
        </p>
        <p className="text-muted-foreground">
          {option.lastInboundAt
            ? t("replyChannel.dndContacted", { channel: label, setting })
            : t("replyChannel.dndNoContact", { channel: label, setting })}
        </p>
        <div>
          <Button
            size="sm"
            variant="outline"
            disabled={lift.isPending}
            onClick={() => lift.mutate()}
          >
            {lift.isPending
              ? t("replyChannel.turningOff")
              : t("replyChannel.turnOff", { setting })}
          </Button>
        </div>
      </div>
    </div>
  );
}

function NewEmailComposer({
  contactId,
  address,
  onSent,
}: {
  contactId: string;
  address: string | null;
  onSent: (detail: ConversationDetail) => void;
}) {
  const t = useTranslations("inbox");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const start = useMutation({
    mutationFn: () =>
      client.crm.startEmailConversation({
        contactId,
        subject: subject.trim(),
        body: body.trim(),
      }),
    onSuccess: (detail) => {
      setSubject("");
      setBody("");
      onSent(detail);
    },
    onError: (error) =>
      toast.error(
        error instanceof ContactDndBlockedError ||
          error instanceof EmailConversationUnavailableError
          ? error.message
          : t("replyChannel.sendFailed"),
      ),
  });
  const canSend =
    subject.trim().length > 0 && body.trim().length > 0 && !start.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSend) start.mutate();
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex max-w-3xl flex-col gap-2 p-3 lg:px-4 lg:pb-4"
    >
      {address ? (
        <p className="text-xs text-muted-foreground">
          {t("replyChannel.newEmailTo", { address })}
        </p>
      ) : null}
      <Input
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
        maxLength={EMAIL_SUBJECT_MAX_LENGTH}
        placeholder={t("replyChannel.subjectPlaceholder")}
        aria-label={t("replyChannel.subject")}
        disabled={start.isPending}
      />
      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (canSend) start.mutate();
          }
        }}
        maxLength={MESSAGE_MAX_LENGTH}
        placeholder={t("replyChannel.messagePlaceholder")}
        aria-label={t("replyChannel.messagePlaceholder")}
        className="min-h-24"
        disabled={start.isPending}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={!canSend}>
          {start.isPending ? t("replyChannel.sending") : t("replyChannel.send")}
          <SendHorizontalIcon data-icon="inline-end" />
        </Button>
      </div>
    </form>
  );
}
