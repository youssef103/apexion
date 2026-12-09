"use client";

import { useTranslations } from "next-intl";

import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import {
  attachmentMimeSchema,
  type AttachmentInput,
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
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useState,
} from "react";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/features/inbox/components/use-hydrated";
import { useConversationActions } from "@/features/inbox/components/use-inbox";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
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

export function Composer({
  conversation,
  onTyping,
  onSent,
}: {
  conversation: ConversationSummary;
  onTyping?: (typing: boolean) => void;
  /** After the server saved the reply (e.g. to refresh another view of it). */
  onSent?: (detail: ConversationDetail) => void;
}) {
  const tA11y = useTranslations("a11y");
  const { reply } = useConversationActions(conversation.id);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [picker, setPicker] = useState<"snippets" | "links" | null>(null);
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const snippets = useQuery({
    ...orpc.marketing.snippets.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: picker === "snippets" && features.snippets,
  });
  const links = useQuery({
    ...orpc.marketing.triggerLinks.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: picker === "links" && features.triggerLinks,
  });
  const isApple = useIsApple();
  const closed = nextState(conversation.state, "reply") === null;
  const hasDraft = draft.trim().length > 0 || attachments.length > 0;
  const canSend = !closed && !reply.isPending && !uploading && hasDraft;

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    setUploadError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const mime = attachmentMimeSchema.safeParse(file.type);
        if (!mime.success) {
          throw new Error(`${file.name}: use PNG, JPEG, GIF, WebP or PDF.`);
        }
        const upload = await client.channels.createAttachmentUpload({
          name: file.name,
          mime: mime.data,
          size: file.size,
        });
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: upload.headers,
          body: file,
        });
        if (!response.ok) throw new Error(`Couldn't upload ${file.name}.`);
        setAttachments((current) => [
          ...current,
          {
            key: upload.key,
            name: file.name,
            mime: mime.data,
            size: file.size,
          },
        ]);
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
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
          setAttachments((current) =>
            current.filter(
              (file) => !files.some((sent) => sent.key === file.key),
            ),
          );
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
      {attachments.length > 0 || uploading || uploadError ? (
        <div className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center gap-2">
          {attachments.map((file) => (
            <button
              key={file.key}
              type="button"
              onClick={() =>
                setAttachments((current) =>
                  current.filter((item) => item.key !== file.key),
                )
              }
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
          {uploadError ? (
            <span role="alert" className="text-xs text-destructive">
              {uploadError}
            </span>
          ) : null}
        </div>
      ) : null}
      <InputGroup className="mx-auto max-w-3xl rounded-xl bg-card shadow-soft">
        <InputGroupTextarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (!closed) onTyping?.(event.target.value.trim().length > 0);
          }}
          onBlur={() => onTyping?.(false)}
          onKeyDown={onKeyDown}
          disabled={closed && !hasDraft}
          maxLength={MESSAGE_MAX_LENGTH}
          placeholder={
            closed ? "This conversation is closed" : "Reply to the visitor…"
          }
          aria-label={tA11y("reply")}
          className="max-h-48 min-h-20"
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
      <Dialog
        open={picker !== null}
        onOpenChange={(open) => {
          if (!open) setPicker(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {picker === "snippets"
                ? "Insert a snippet"
                : "Insert a trigger link"}
            </DialogTitle>
            <DialogDescription>
              {picker === "snippets"
                ? "Pick reusable text to add to your reply."
                : "Pick a tracked link to add to your reply."}
            </DialogDescription>
          </DialogHeader>
          {picker === "snippets" ? (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {snippets.data?.items.some(
                (snippet) => snippet.type === "text",
              ) ? (
                snippets.data.items
                  .filter((snippet) => snippet.type === "text")
                  .map((snippet) => (
                    <button
                      key={snippet.id}
                      type="button"
                      onClick={() => insertText(snippet.body)}
                      className="flex w-full flex-col items-start gap-0.5 rounded-md border p-3 text-left transition-colors hover:bg-muted"
                    >
                      <span className="text-sm font-medium">
                        {snippet.name}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {snippet.body}
                      </span>
                    </button>
                  ))
              ) : snippets.isError ? (
                <div className="py-6 text-center text-sm">
                  <p className="text-destructive">
                    Couldn&apos;t load snippets.
                  </p>
                  <button
                    type="button"
                    onClick={() => void snippets.refetch()}
                    className="mt-2 text-sm font-medium underline"
                  >
                    Try again
                  </button>
                </div>
              ) : snippets.isLoading ? (
                <LoadingRegion label="Loading snippets" className="py-3">
                  <SkeletonRows rows={4} />
                </LoadingRegion>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No text snippets yet. Create one in Marketing.
                </p>
              )}
            </div>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {links.data?.items.length ? (
                links.data.items.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => insertText(link.url)}
                    className="flex w-full flex-col items-start gap-0.5 rounded-md border p-3 text-left transition-colors hover:bg-muted"
                  >
                    <span className="text-sm font-medium">{link.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {link.url}
                    </span>
                  </button>
                ))
              ) : links.isError ? (
                <div className="py-6 text-center text-sm">
                  <p className="text-destructive">
                    Couldn&apos;t load trigger links.
                  </p>
                  <button
                    type="button"
                    onClick={() => void links.refetch()}
                    className="mt-2 text-sm font-medium underline"
                  >
                    Try again
                  </button>
                </div>
              ) : links.isLoading ? (
                <LoadingRegion label="Loading trigger links" className="py-3">
                  <SkeletonRows rows={4} />
                </LoadingRegion>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No trigger links yet. Create one in Marketing.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </form>
  );
}
