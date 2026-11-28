"use client";

import { SUGGESTED_QUESTIONS_MAX } from "@systemcraft/shared";
import {
  ArrowRightIcon,
  BookOpenIcon,
  RotateCwIcon,
  UserRoundIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { Badge } from "@systemcraft/design-system/components";
import { Button } from "@systemcraft/design-system/ui/button";
import { cn } from "@/lib/utils";
import type { AttachmentInput } from "@systemcraft/shared";
import type { WidgetAppearance, WidgetMember, WidgetMessage } from "./types";
import { WidgetComposer } from "./widget-composer";
import { WidgetContactForm, type ContactSubmit } from "./widget-contact-form";
import { WidgetHeader } from "./widget-header";
import { WidgetMessages, WidgetTyping } from "./widget-messages";
import { widgetThemeStyle } from "./widget-theme";

/** How close to the end counts as reading the latest messages. */
const STICK_TO_END_PX = 64;

function SuggestedQuestions({
  questions,
  onSelect,
}: {
  questions: readonly string[];
  onSelect?: (question: string) => void;
}) {
  const t = useTranslations("widget");
  if (questions.length === 0) return null;
  return (
    <div className="ps-9">
      <ul
        aria-label={t("chat.suggestedQuestions")}
        className="w-full overflow-hidden rounded-xl ring-1 ring-foreground/10"
      >
        {questions.slice(0, SUGGESTED_QUESTIONS_MAX).map((question) => (
          <li key={question} className="border-b last:border-b-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onSelect?.(question)}
              className="group/question h-auto min-h-11 w-full gap-3 rounded-none px-3.5 py-2.5 text-start text-[13px] leading-snug font-normal whitespace-normal focus-visible:ring-inset motion-reduce:scale-none! motion-reduce:transition-none"
            >
              <span className="min-w-0 flex-1">{question}</span>
              <ArrowRightIcon
                className="size-3.5 shrink-0 text-(--widget-accent) motion-safe:transition-transform motion-safe:group-hover/question:translate-x-0.5 rtl:motion-safe:group-hover/question:-translate-x-0.5"
                aria-hidden
              />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry?: () => void }) {
  const t = useTranslations("widget");
  return (
    <div className="m-auto flex flex-col items-center gap-2 px-6 text-center">
      <p role="alert" className="text-sm text-muted-foreground">
        {t("chat.loadError")}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="motion-reduce:scale-none! motion-reduce:transition-none"
      >
        <RotateCwIcon className="size-3.5" aria-hidden />
        {t("common.retry")}
      </Button>
    </div>
  );
}

function ConversationMessages({
  appearance,
  messages,
  showGreeting,
  suggestionsShown,
  preview,
  loadError,
}: {
  appearance: WidgetAppearance;
  messages: readonly WidgetMessage[];
  showGreeting: boolean;
  suggestionsShown: boolean;
  preview: boolean;
  loadError: { onRetry: () => void } | null;
}) {
  const t = useTranslations("widget");
  return (
    <>
      {loadError ? (
        <LoadError onRetry={loadError.onRetry} />
      ) : (
        <>
          {preview && suggestionsShown ? (
            <Badge variant="secondary" className="mx-auto">
              <BookOpenIcon aria-hidden />
              {t("chat.answersFromKnowledgeBase")}
            </Badge>
          ) : null}
          <div role="log" aria-live="polite" aria-label={t("chat.messages")}>
            <WidgetMessages
              agentName={appearance.agentName}
              agentAvatarUrl={appearance.agentAvatarUrl}
              greeting={showGreeting ? appearance.greeting : null}
              messages={messages}
            />
          </div>
        </>
      )}
    </>
  );
}

type ConversationScrollProps = {
  appearance: WidgetAppearance;
  messages: readonly WidgetMessage[];
  showGreeting: boolean;
  suggestionsShown: boolean;
  preview: boolean;
  loadError: { onRetry: () => void } | null;
  notice: string | null | undefined;
  typing: { sender: WidgetMember | null } | null;
  onSelectQuestion?: (question: string) => void;
  afterMessages: ReactNode;
};

function ConversationScroll({
  appearance,
  messages,
  showGreeting,
  suggestionsShown,
  preview,
  loadError,
  notice,
  typing,
  onSelectQuestion,
  afterMessages,
}: ConversationScrollProps) {
  const t = useTranslations("widget");
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const lastMessage = messages.at(-1);
  const lastMessageId = lastMessage?.id;
  // A streaming reply grows without changing its id.
  const lastMessageLength = lastMessage?.body.length;
  const ownMessageLast = lastMessage?.author === "visitor";
  const typingShown = typing !== null;
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !(stickToEnd.current || ownMessageLast)) return;
    element.scrollTop = element.scrollHeight;
  }, [lastMessageId, lastMessageLength, ownMessageLast, notice, typingShown]);

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label={t("chat.history")}
      tabIndex={preview ? undefined : 0}
      onScroll={(event) => {
        const element = event.currentTarget;
        stickToEnd.current =
          element.scrollHeight - element.scrollTop - element.clientHeight <
          STICK_TO_END_PX;
      }}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
    >
      <ConversationMessages
        appearance={appearance}
        messages={messages}
        showGreeting={showGreeting}
        suggestionsShown={suggestionsShown}
        preview={preview}
        loadError={loadError}
      />
      <div aria-live="polite" className="empty:-mt-3">
        {typing ? <WidgetTyping sender={typing.sender} /> : null}
      </div>
      {suggestionsShown ? (
        <div inert={preview} className="contents">
          <SuggestedQuestions
            questions={appearance.suggestedQuestions}
            onSelect={onSelectQuestion}
          />
        </div>
      ) : null}
      {afterMessages ? (
        <div inert={preview} className="contents">
          {afterMessages}
        </div>
      ) : null}
    </div>
  );
}

type ComposerFooterProps = {
  preview: boolean;
  connection: string | null | undefined;
  notice: string | null | undefined;
  talkToHumanShown: boolean;
  onTalkToHuman?: () => void;
  onSend?: (
    body: string,
    attachments?: readonly AttachmentInput[],
  ) => Promise<boolean> | void;
  /** Present while the agent is off: the composer becomes the contact form. */
  onContactSubmit?: (input: ContactSubmit) => Promise<boolean> | void;
  /** Replaces the contact form after the visitor left their details. */
  contactConfirmation?: string | null;
  onTyping?: (typing: boolean) => void;
  autoFocus: boolean;
};

function ComposerFooter({
  preview,
  connection,
  notice,
  talkToHumanShown,
  onTalkToHuman,
  onSend,
  onContactSubmit,
  contactConfirmation,
  onTyping,
  autoFocus,
}: ComposerFooterProps) {
  const t = useTranslations("widget");
  return (
    <div
      inert={preview}
      className="flex shrink-0 flex-col gap-2 border-t px-3 pt-2 pb-3"
    >
      <p
        role="status"
        className="flex items-center justify-center gap-1.5 px-1 text-xs text-muted-foreground empty:-mt-2"
      >
        {connection}
      </p>
      <p
        role="status"
        className="px-1 text-center text-xs text-destructive empty:-mt-2"
      >
        {notice}
      </p>
      {talkToHumanShown ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onTalkToHuman}
          className="mx-auto text-muted-foreground motion-reduce:scale-none! motion-reduce:transition-none"
        >
          <UserRoundIcon className="size-3.5" aria-hidden />
          {t("chat.talkToHuman")}
        </Button>
      ) : null}
      {onContactSubmit ? (
        contactConfirmation ? (
          <p
            role="status"
            className="rounded-lg bg-muted/50 px-3 py-2 text-center text-sm text-muted-foreground"
          >
            {contactConfirmation}
          </p>
        ) : (
          <WidgetContactForm onSubmit={onContactSubmit} autoFocus={autoFocus} />
        )
      ) : (
        <WidgetComposer
          onSend={onSend}
          onTyping={onTyping}
          autoFocus={autoFocus}
        />
      )}
    </div>
  );
}

/**
 * The widget's chat window. Purely presentational: the iframe route and the
 * dashboard preview both render it from plain props.
 */
export function WidgetWindow(props: {
  appearance: WidgetAppearance;
  messages: readonly WidgetMessage[];
  /** Show `appearance.greeting` before the messages. */
  showGreeting?: boolean;
  /** Defaults to: agent on and no visitor message yet. */
  showSuggestedQuestions?: boolean;
  /** Defaults to whether the agent is on. */
  showTalkToHuman?: boolean;
  /** The header's status line; `null` hides it. Defaults to one based on the agent. */
  status?: string | null;
  notice?: string | null;
  /** Shown while the live connection is down, e.g. "Reconnecting…". */
  connection?: string | null;
  /** Replaces the conversation when it couldn't be loaded. */
  loadError?: { onRetry: () => void } | null;
  /** Shown while a member types or the agent works on a reply; a member `sender` is null until one has replied. */
  typing?: { sender: WidgetMember | null } | null;
  /** Cards after the messages, inside the scroll area: booking offer, confirmation. */
  afterMessages?: ReactNode;
  /** A layer over the whole window: the booking panel. */
  overlay?: ReactNode;
  /** Focus the message field when the window opens. */
  autoFocus?: boolean;
  onClose?: () => void;
  onSelectQuestion?: (question: string) => void;
  onTalkToHuman?: () => void;
  /** Resolves to `false` when the message wasn't sent, to put it back. */
  onSend?: (
    body: string,
    attachments?: readonly AttachmentInput[],
  ) => Promise<boolean> | void;
  /** Present while the agent is off: the composer becomes the contact form. */
  onContactSubmit?: (input: ContactSubmit) => Promise<boolean> | void;
  /** Replaces the contact form after the visitor left their details. */
  contactConfirmation?: string | null;
  onTyping?: (typing: boolean) => void;
  /** The dashboard preview: the thread still scrolls, but no control takes focus or clicks. */
  preview?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const t = useTranslations("widget");
  const {
    appearance,
    messages,
    showGreeting = true,
    showSuggestedQuestions,
    showTalkToHuman,
    status,
    notice,
    connection = null,
    loadError = null,
    typing = null,
    autoFocus = false,
    afterMessages = null,
    overlay = null,
    onClose,
    onSelectQuestion,
    onTalkToHuman,
    onSend,
    onContactSubmit,
    contactConfirmation,
    onTyping,
    preview = false,
    className,
    style,
  } = props;
  const hasVisitorMessage = messages.some(
    (message) => message.author === "visitor",
  );
  const suggestionsShown =
    !loadError &&
    (showSuggestedQuestions ?? (appearance.agentEnabled && !hasVisitorMessage));
  const talkToHumanShown =
    !loadError && (showTalkToHuman ?? appearance.agentEnabled);
  // `undefined` falls back to the agent-based line; `null` hides it.
  const statusLine =
    status !== undefined
      ? status
      : appearance.agentEnabled
        ? t("chat.repliesRightAway")
        : t("chat.personWillReply");

  return (
    <section
      aria-label={t("chat.chatWith", { agent: appearance.agentName })}
      style={{ ...widgetThemeStyle(appearance.color), ...style }}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl bg-background text-foreground shadow-2xl ring-1 shadow-black/15 ring-foreground/10 dark:shadow-black/50",
        className,
      )}
    >
      <div inert={preview} className="contents">
        <WidgetHeader
          agentName={appearance.agentName}
          agentAvatarUrl={appearance.agentAvatarUrl}
          status={statusLine}
          preview={preview}
          onClose={onClose}
        />
      </div>
      <ConversationScroll
        appearance={appearance}
        messages={messages}
        showGreeting={showGreeting}
        suggestionsShown={suggestionsShown}
        preview={preview}
        loadError={loadError}
        notice={notice}
        typing={typing}
        onSelectQuestion={onSelectQuestion}
        afterMessages={afterMessages}
      />
      {overlay ? (
        <div inert={preview} className="contents">
          {overlay}
        </div>
      ) : null}
      <ComposerFooter
        preview={preview}
        connection={connection}
        notice={notice}
        talkToHumanShown={talkToHumanShown}
        onTalkToHuman={onTalkToHuman}
        onSend={onSend}
        onContactSubmit={onContactSubmit}
        contactConfirmation={contactConfirmation}
        onTyping={onTyping}
        autoFocus={autoFocus}
      />
    </section>
  );
}
