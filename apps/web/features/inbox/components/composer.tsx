"use client";

import { ImproveWithAi } from "@/components/ui/ai-improve/improve-with-ai";
import { useTranslations } from "next-intl";

import {
  type ConversationDetail,
  type ConversationState,
  type ConversationSummary,
  MESSAGE_MAX_LENGTH,
  nextState,
} from "@systemcraft/shared";
import {
  Link2Icon,
  PaperclipIcon,
  SendHorizontalIcon,
  TextQuoteIcon,
  XIcon,
} from "lucide-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useState,
} from "react";
import { orpc } from "@/lib/orpc/client";
import {
  MergeFieldPicker,
  MergeSuggestList,
  useMergeInsert,
  useMergeSuggest,
} from "@/components/ui/merge-fields";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/features/inbox/components/use-hydrated";
import { useConversationActions } from "@/features/inbox/components/use-inbox";
import { EmailComposer } from "@/features/inbox/components/email-composer";
import { emailPayload } from "@/features/inbox/components/email-composer-logic";
import {
  InsertPickerDialog,
  type InsertPicker,
} from "@/features/inbox/components/insert-picker-dialog";
import { useAttachmentUploads } from "@/features/inbox/components/use-attachment-uploads";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@systemcraft/design-system/components";
function hintFor(state: ConversationState): string {
  switch (state) {
    case "ai":
      return "Sending a reply takes over from the agent.";
    case "waiting":
      return "Sending a reply takes over this conversation.";
    case "human":
      return "The agent stays out of this conversation until you hand it back.";
    case "closed":
      return "This conversation is closed. The visitor can start a new one from the widget.";
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled state: ${String(unhandled)}`);
    }
  }
}

function useIsApple(): boolean {
  const hydrated = useHydrated();
  return hydrated && /Mac|iPhone|iPad/.test(navigator.userAgent);
}

/**
 * The reply box of a conversation. Email conversations get the full email
 * composer; every other channel keeps the plain reply box below.
 */
export function Composer({
  conversation,
  onTyping,
  onSent,
  recipient = null,
}: {
  conversation: ConversationSummary;
  onTyping?: (typing: boolean) => void;
  /** After the server saved the reply (e.g. to refresh another view of it). */
  onSent?: (detail: ConversationDetail) => void;
  /** Email only: the address the reply goes to, when known. */
  recipient?: string | null;
}) {
  if (conversation.channel === "email") {
    return (
      <EmailReplyComposer
        conversation={conversation}
        recipient={recipient ?? conversation.contactEmail}
        {...(onSent ? { onSent } : {})}
      />
    );
  }
  return (
    <ChatComposer
      conversation={conversation}
      {...(onTyping ? { onTyping } : {})}
      {...(onSent ? { onSent } : {})}
    />
  );
}

function EmailReplyComposer({
  conversation,
  recipient,
  onSent,
}: {
  conversation: ConversationSummary;
  recipient: string | null;
  onSent?: (detail: ConversationDetail) => void;
}) {
  const { reply } = useConversationActions(conversation.id);
  const closed = nextState(conversation.state, "reply") === null;
  return (
    <EmailComposer
      mode="reply"
      recipient={recipient}
      conversationId={conversation.id}
      closed={closed}
      pending={reply.isPending}
      onSubmit={async (submission) => {
        const detail = await reply.mutateAsync({
          id: conversation.id,
          ...emailPayload(submission),
          attachments: submission.attachments,
        });
        onSent?.(detail);
      }}
    />
  );
}

function ChatComposer({
  conversation,
  onTyping,
  onSent,
}: {
  conversation: ConversationSummary;
  onTyping?: (typing: boolean) => void;
  onSent?: (detail: ConversationDetail) => void;
}) {
  const tA11y = useTranslations("a11y");
  const { reply } = useConversationActions(conversation.id);
  const [draft, setDraft] = useState("");
  const changeDraft = (next: string) => {
    setDraft(next);
    if (!closed) onTyping?.(next.trim().length > 0);
  };
  const { ref: replyRef, insert: insertMerge } =
    useMergeInsert<HTMLTextAreaElement>(draft, changeDraft, MESSAGE_MAX_LENGTH);
  const suggest = useMergeSuggest<HTMLTextAreaElement>({
    ref: replyRef,
    value: draft,
    onValueChange: changeDraft,
    maxLength: MESSAGE_MAX_LENGTH,
  });
  const uploads = useAttachmentUploads();
  const { attachments, uploading } = uploads;
  const [picker, setPicker] = useState<InsertPicker | null>(null);
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const isApple = useIsApple();
  const closed = nextState(conversation.state, "reply") === null;
  const hasDraft = draft.trim().length > 0 || attachments.length > 0;
  const canSend = !closed && !reply.isPending && !uploading && hasDraft;

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    void uploads.addFiles(files);
  }

  function send() {
    if (!canSend) return;
    onTyping?.(false);
    const body = draft;
    const files = attachments;
    // The draft stays editable while sending; keep whatever was typed since.
    reply.mutate(
      { id: conversation.id, body, attachments: files },
      {
        onSuccess: (detail) => {
          onSent?.(detail);
          setDraft((current) =>
            current.startsWith(body)
              ? current.slice(body.length).trimStart()
              : current,
          );
          uploads.removeSent(files);
        },
      },
    );
  }

  function insertText(text: string) {
    const separator = draft.length > 0 && !draft.endsWith(" ") ? " " : "";
    setDraft(`${draft}${separator}${text}`.slice(0, MESSAGE_MAX_LENGTH));
    setPicker(null);
    onTyping?.(true);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      send();
    }
  }

  return (
    <form onSubmit={onSubmit} className="shrink-0 p-3 lg:px-4 lg:pb-4">
      {attachments.length > 0 || uploading || uploads.error ? (
        <div className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center gap-2">
          {attachments.map((file) => (
            <button
              key={file.key}
              type="button"
              onClick={() => uploads.remove(file.key)}
              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
            >
              {file.name}
              <XIcon className="size-3" aria-hidden />
              <span className="sr-only">Remove {file.name}</span>
            </button>
          ))}
          {uploading ? (
            <span className="text-xs text-muted-foreground">Uploading…</span>
          ) : null}
          {uploads.error ? (
            <span role="alert" className="text-xs text-destructive">
              {uploads.error}
            </span>
          ) : null}
        </div>
      ) : null}
      <InputGroup className="mx-auto max-w-3xl rounded-xl bg-card shadow-soft">
        <InputGroupTextarea
          {...suggest.fieldProps}
          ref={replyRef}
          value={draft}
          onChange={(event) => {
            changeDraft(event.target.value);
            suggest.refresh();
          }}
          onBlur={() => {
            suggest.fieldProps.onBlur();
            onTyping?.(false);
          }}
          onKeyDown={(event) => {
            if (!suggest.onKeyDown(event)) onKeyDown(event);
          }}
          disabled={closed && !hasDraft}
          maxLength={MESSAGE_MAX_LENGTH}
          placeholder={
            closed ? "This conversation is closed" : "Reply to the visitor…"
          }
          aria-label={tA11y("reply")}
          className="max-h-48 min-h-20"
        />
        <MergeSuggestList
          suggest={suggest}
          className="top-auto bottom-full mt-0 mb-1"
        />
        <InputGroupAddon align="block-end" className="gap-3">
          <p className="min-w-0 flex-1 text-left text-xs font-normal text-muted-foreground">
            {closed && hasDraft
              ? "This conversation is closed, so your reply wasn't sent. Copy it if you still need it."
              : hintFor(conversation.state)}
          </p>
          {closed ? null : (
            <>
              <kbd className="hidden shrink-0 font-sans text-xs font-normal text-muted-foreground sm:inline">
                {isApple ? "⌘ Enter" : "Ctrl Enter"}
              </kbd>
              {features.snippets ? (
                <button
                  type="button"
                  onClick={() => setPicker("snippets")}
                  aria-label={tA11y("insertSnippet")}
                  title="Insert a snippet"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <TextQuoteIcon className="size-4" aria-hidden />
                </button>
              ) : null}
              <MergeFieldPicker
                onPick={insertMerge}
                returnFocusRef={replyRef}
              />
              <ImproveWithAi
                variant="icon"
                format="plain"
                purpose="chat"
                value={draft}
                disabled={closed || reply.isPending}
                onApply={(text) => changeDraft(text.slice(0, MESSAGE_MAX_LENGTH))}
              />
              {features.triggerLinks ? (
                <button
                  type="button"
                  onClick={() => setPicker("links")}
                  aria-label={tA11y("insertTriggerLink")}
                  title="Insert a trigger link"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Link2Icon className="size-4" aria-hidden />
                </button>
              ) : null}
              <label
                className={cn(
                  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  uploading && "cursor-not-allowed text-muted-foreground/60",
                )}
              >
                <PaperclipIcon className="size-4" aria-hidden />
                <span className="sr-only">Attach an image or PDF</span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                  className="sr-only"
                  onChange={onFiles}
                  disabled={uploading}
                  aria-label={tA11y("attachImageOrPdf")}
                />
              </label>
              <InputGroupButton
                type="submit"
                variant="default"
                size="sm"
                disabled={!canSend}
                className="shrink-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100!"
              >
                Send
                <SendHorizontalIcon data-icon="inline-end" />
              </InputGroupButton>
            </>
          )}
        </InputGroupAddon>
      </InputGroup>
      <InsertPickerDialog
        picker={picker}
        onClose={() => setPicker(null)}
        onInsert={insertText}
      />
    </form>
  );
}
