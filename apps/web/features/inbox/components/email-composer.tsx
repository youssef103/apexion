"use client";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import type { Editor } from "@tiptap/react";
import {
  EMAIL_FROM_NAME_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  type ConversationDetail,
} from "@systemcraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClockIcon,
  ChevronDownIcon,
  Link2Icon,
  PaperclipIcon,
  SendHorizontalIcon,
  SmileIcon,
  TextQuoteIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  MergeFieldPicker,
  useMergeCatalog,
  useMergeInsert,
} from "@/components/ui/merge-fields";
import {
  InsertPickerDialog,
  type InsertPicker,
} from "@/features/inbox/components/insert-picker-dialog";
import {
  EMAIL_EMOJI,
  canSendEmailDraft,
  checkEmailDraft,
  textToEditorNodes,
  type EmailSubmission,
} from "@/features/inbox/components/email-composer-logic";
import { EmailRecipientField } from "@/features/inbox/components/email-recipient-field";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { emailHtmlToText, sanitizeEmailHtml } from "@/lib/email/email-html";
import { useAttachmentUploads } from "@/features/inbox/components/use-attachment-uploads";
import { useHydrated } from "@/features/inbox/components/use-hydrated";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

export type { EmailSubmission };

const TOOL_CLASS =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50";

function Chip({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <span
      title={label}
      dir="auto"
      className="inline-flex max-w-full items-center truncate rounded-full border bg-muted/50 px-2 py-0.5 text-xs"
    >
      {children}
    </span>
  );
}

function HeaderRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="w-14 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

/** The connected mailbox that email goes out from: the workspace default. */
function useSendingMailbox() {
  const { data } = useQuery({
    ...orpc.mailboxes.list.queryOptions(),
    retry: false,
    staleTime: 60_000,
  });
  const items = data?.items ?? [];
  return (
    items.find(
      (mailbox) => mailbox.isDefault && mailbox.status === "connected",
    ) ??
    items.find((mailbox) => mailbox.status === "connected") ??
    null
  );
}

/**
 * The one email composer. A new email (contact page) and a reply in an email
 * conversation (Inbox and contact page) both render it, so they cannot drift.
 * The body is written in the shared rich-text editor and goes out as HTML with
 * a plain-text alternative; the server sanitizes it and writes both. Merge
 * fields are written as tokens here and filled in by the server when sending.
 * Cc, Bcc and the sender name belong to the one email being written.
 */
export function EmailComposer({
  mode,
  recipient,
  conversationId,
  closed = false,
  pending,
  onSubmit,
}: {
  /** `new` asks for a subject; `reply` keeps the thread's subject. */
  mode: "new" | "reply";
  recipient: string | null;
  /** The open conversation, which enables the Internal comment tab. */
  conversationId: string | null;
  closed?: boolean;
  pending: boolean;
  /** Rejects when the send failed, so the draft is kept. */
  onSubmit: (values: EmailSubmission) => Promise<void>;
}) {
  const t = useTranslations("inbox");
  const tMerge = useTranslations("marketing");
  const format = useFormatter();
  const hydrated = useHydrated();
  const mailbox = useSendingMailbox();
  const catalog = useMergeCatalog();
  const uploads = useAttachmentUploads();
  const [tab, setTab] = useState<"email" | "comment">("email");
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  // null: the mailbox's own display name is used.
  const [fromNameDraft, setFromNameDraft] = useState<string | null>(null);
  const [lastField, setLastField] = useState<"subject" | "body">("body");
  const editorRef = useRef<Editor | null>(null);
  const editorDomRef = useRef<HTMLElement | null>(null);
  const latestHtml = useRef("");
  const [picker, setPicker] = useState<InsertPicker | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const {
    ref: subjectRef,
    insert: insertInSubject,
    rejected: subjectRejected,
  } = useMergeInsert<HTMLInputElement>(
    subject,
    setSubject,
    EMAIL_SUBJECT_MAX_LENGTH,
  );
  const { data: features } = useQuery(orpc.features.get.queryOptions());

  const body = emailHtmlToText(sanitizeEmailHtml(bodyHtml));
  const mailboxName = mailbox?.displayName ?? "";
  const fromName = (fromNameDraft ?? mailboxName).trim();
  // Only a name that differs from the mailbox's is sent along.
  const fromNameOverride = fromName !== mailboxName ? fromName : "";

  const check = checkEmailDraft({
    mode,
    subject,
    body,
    hasAttachments: uploads.attachments.length > 0,
    catalog: catalog.groups,
    skipNamespaces: catalog.skipNamespaces,
    cc,
    bcc,
    fromName,
  });
  const canSend =
    !closed && !pending && !uploads.uploading && canSendEmailDraft(check);
  const hasDraft =
    subject.length > 0 ||
    bodyHtml.length > 0 ||
    cc.length > 0 ||
    bcc.length > 0 ||
    uploads.attachments.length > 0;
  const isApple = hydrated && /Mac|iPhone|iPad/.test(navigator.userAgent);

  async function send() {
    if (!canSend) return;
    const sent = { html: bodyHtml, subject, attachments: uploads.attachments };
    try {
      await onSubmit({
        subject: subject.trim(),
        body,
        bodyHtml,
        cc,
        bcc,
        ...(fromNameOverride ? { fromName: fromNameOverride } : {}),
        attachments: sent.attachments,
      });
    } catch {
      // The caller already told the person why; the draft stays editable.
      return;
    }
    // Keep whatever was typed while the email was going out.
    if (latestHtml.current === sent.html) {
      editorRef.current?.commands.clearContent();
      latestHtml.current = "";
      setBodyHtml("");
    }
    setSubject((current) => (current === sent.subject ? "" : current));
    setCc([]);
    setBcc([]);
    setShowCc(false);
    setShowBcc(false);
    uploads.removeSent(sent.attachments);
  }

  function insertText(text: string) {
    setLastField("body");
    editorRef.current
      ?.chain()
      .focus()
      .insertContent(textToEditorNodes(text))
      .run();
    setPicker(null);
    setEmojiOpen(false);
  }

  function insertToken(token: string) {
    if (lastField === "subject" && mode === "new") insertInSubject(token);
    else insertText(token);
  }

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    void uploads.addFiles(files);
  }

  function discard() {
    setSubject("");
    editorRef.current?.commands.clearContent();
    latestHtml.current = "";
    setBodyHtml("");
    setCc([]);
    setBcc([]);
    setShowCc(false);
    setShowBcc(false);
    setFromNameDraft(null);
    uploads.clear();
  }

  function onSubmitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  const noRoom = subjectRejected;
  const bodyTooLong = check.issues.includes("bodyTooLong");

  return (
    <form
      onSubmit={onSubmitForm}
      className="mx-auto max-w-3xl shrink-0 p-3 lg:px-4 lg:pb-4"
    >
      <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
        <Tabs
          value={tab}
          onValueChange={(value) =>
            setTab(value === "comment" ? "comment" : "email")
          }
          className="border-b px-2 pt-1"
        >
          <TabsList variant="line">
            <TabsTrigger value="email">
              {t("emailComposer.tabEmail")}
            </TabsTrigger>
            <TabsTrigger value="comment" disabled={conversationId === null}>
              {t("emailComposer.tabComment")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {tab === "comment" && conversationId ? (
          <InternalComment conversationId={conversationId} />
        ) : (
          <>
            <div className="flex flex-col gap-0.5 px-3 pt-2">
              <HeaderRow label={t("emailComposer.from")}>
                {mailbox ? (
                  <Chip>{mailbox.address}</Chip>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t("emailComposer.noMailbox")}
                  </span>
                )}
                {mailbox ? (
                  <>
                    <label
                      htmlFor="email-composer-from-name"
                      className="ms-2 text-xs text-muted-foreground"
                    >
                      {t("emailComposer.fromName")}
                    </label>
                    <input
                      id="email-composer-from-name"
                      type="text"
                      value={fromNameDraft ?? mailboxName}
                      maxLength={EMAIL_FROM_NAME_MAX_LENGTH}
                      disabled={closed || pending}
                      dir="auto"
                      aria-invalid={
                        check.issues.includes("fromNameInvalid") || undefined
                      }
                      placeholder={t("emailComposer.fromNamePlaceholder")}
                      onChange={(event) => setFromNameDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.preventDefault();
                      }}
                      className="h-6 min-w-24 max-w-48 flex-1 rounded-md border bg-muted/50 px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid=true]:border-destructive"
                    />
                  </>
                ) : null}
              </HeaderRow>
              <div className="flex items-start justify-between gap-2">
                <HeaderRow label={t("emailComposer.to")}>
                  {recipient ? <Chip>{recipient}</Chip> : null}
                </HeaderRow>
                <div className="flex shrink-0 items-center gap-1 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={closed}
                    aria-pressed={showCc}
                    onClick={() => {
                      if (showCc) setCc([]);
                      setShowCc(!showCc);
                    }}
                  >
                    {t("emailComposer.cc")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={closed}
                    aria-pressed={showBcc}
                    onClick={() => {
                      if (showBcc) setBcc([]);
                      setShowBcc(!showBcc);
                    }}
                  >
                    {t("emailComposer.bcc")}
                  </Button>
                </div>
              </div>
              {showCc ? (
                <EmailRecipientField
                  label={t("emailComposer.cc")}
                  values={cc}
                  onChange={setCc}
                  disabled={closed || pending}
                />
              ) : null}
              {showBcc ? (
                <EmailRecipientField
                  label={t("emailComposer.bcc")}
                  values={bcc}
                  onChange={setBcc}
                  disabled={closed || pending}
                />
              ) : null}
            </div>
            {mode === "new" ? (
              <div className="flex items-center gap-2 border-t px-3">
                <label
                  htmlFor="email-composer-subject"
                  className="w-14 shrink-0 text-xs text-muted-foreground"
                >
                  {t("emailComposer.subject")}
                </label>
                <Input
                  id="email-composer-subject"
                  ref={subjectRef}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  onFocus={() => setLastField("subject")}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  maxLength={EMAIL_SUBJECT_MAX_LENGTH}
                  placeholder={t("emailComposer.subjectPlaceholder")}
                  disabled={closed || pending}
                  className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
                />
              </div>
            ) : null}
            <div
              className="border-t"
              onFocusCapture={() => setLastField("body")}
            >
              <RichTextEditor
                ai="email"
                value={bodyHtml}
                onChange={(html) => {
                  latestHtml.current = html;
                  setBodyHtml(html);
                }}
                ariaLabel={t("emailComposer.bodyPlaceholder")}
                placeholder={t("emailComposer.bodyPlaceholder")}
                minHeight="8rem"
                disabled={closed}
                strike={false}
                onSubmitShortcut={() => void send()}
                onEditor={(editor) => {
                  editorRef.current = editor;
                  editorDomRef.current = editor?.view.dom ?? null;
                }}
              />
            </div>
            {uploads.attachments.length > 0 ||
            uploads.uploading ||
            uploads.error ? (
              <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
                {uploads.attachments.map((file) => (
                  <button
                    key={file.key}
                    type="button"
                    onClick={() => uploads.remove(file.key)}
                    className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
                  >
                    {file.name}
                    <XIcon className="size-3" aria-hidden />
                    <span className="sr-only">
                      {t("emailComposer.removeFile", { name: file.name })}
                    </span>
                  </button>
                ))}
                {uploads.uploading ? (
                  <span className="text-xs text-muted-foreground">
                    {t("emailComposer.uploading")}
                  </span>
                ) : null}
                {uploads.error ? (
                  <span role="alert" className="text-xs text-destructive">
                    {uploads.error}
                  </span>
                ) : null}
              </div>
            ) : null}
            {bodyTooLong ? (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {t("emailComposer.bodyTooLong", {
                  max: format.number(MESSAGE_MAX_LENGTH),
                })}
              </p>
            ) : null}
            {check.issues.includes("recipientsInvalid") ? (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {t("emailComposer.recipientsInvalid")}
              </p>
            ) : null}
            {check.issues.includes("fromNameInvalid") ? (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {t("emailComposer.fromNameInvalid")}
              </p>
            ) : null}
            {check.issues.includes("subjectInvalid") ? (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {t("emailComposer.subjectInvalid")}
              </p>
            ) : null}
            {check.badTokens.length > 0 ? (
              <p role="alert" className="px-3 pb-2 text-xs text-destructive">
                {t("emailComposer.badTokens", {
                  tokens: format.list(check.badTokens, { type: "conjunction" }),
                })}
              </p>
            ) : null}
            {noRoom ? (
              <p
                role="status"
                className="px-3 pb-2 text-xs text-muted-foreground"
              >
                {tMerge("mergeFields.noRoom")}
              </p>
            ) : null}
            {closed ? (
              <p className="px-3 pb-2 text-xs text-muted-foreground">
                {t("emailComposer.closedNote")}
              </p>
            ) : null}
            <div className="flex items-center gap-0.5 border-t px-2 py-1.5">
              <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                <PopoverTrigger
                  render={
                    <button
                      type="button"
                      className={TOOL_CLASS}
                      disabled={closed}
                      aria-label={t("emailComposer.emoji")}
                      title={t("emailComposer.emoji")}
                    />
                  }
                >
                  <SmileIcon className="size-4" aria-hidden />
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64 p-2">
                  <div
                    role="group"
                    aria-label={t("emailComposer.emoji")}
                    className="grid grid-cols-8 gap-1"
                  >
                    {EMAIL_EMOJI.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => insertText(emoji)}
                        className="rounded-md p-1 text-lg hover:bg-muted"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
              {features?.triggerLinks ? (
                <button
                  type="button"
                  className={TOOL_CLASS}
                  disabled={closed}
                  onClick={() => setPicker("links")}
                  aria-label={t("emailComposer.link")}
                  title={t("emailComposer.link")}
                >
                  <Link2Icon className="size-4" aria-hidden />
                </button>
              ) : null}
              <label
                className={cn(
                  TOOL_CLASS,
                  "cursor-pointer",
                  (closed || uploads.uploading) &&
                    "pointer-events-none opacity-50",
                )}
                title={t("emailComposer.attach")}
              >
                <PaperclipIcon className="size-4" aria-hidden />
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                  className="sr-only"
                  onChange={onFiles}
                  disabled={closed || uploads.uploading}
                  aria-label={t("emailComposer.attach")}
                />
              </label>
              {features?.snippets ? (
                <button
                  type="button"
                  className={TOOL_CLASS}
                  disabled={closed}
                  onClick={() => setPicker("snippets")}
                  aria-label={t("emailComposer.snippets")}
                  title={t("emailComposer.snippets")}
                >
                  <TextQuoteIcon className="size-4" aria-hidden />
                </button>
              ) : null}
              <MergeFieldPicker
                onPick={insertToken}
                returnFocusRef={lastField === "subject" ? subjectRef : editorDomRef}
                disabled={closed}
                className="ms-1"
              />
              <div className="ms-auto flex items-center gap-1">
                <kbd className="hidden font-sans text-xs text-muted-foreground sm:inline">
                  {isApple ? "⌘ Enter" : "Ctrl Enter"}
                </kbd>
                <button
                  type="button"
                  className={TOOL_CLASS}
                  disabled={closed || !hasDraft}
                  onClick={discard}
                  aria-label={t("emailComposer.discard")}
                  title={t("emailComposer.discard")}
                >
                  <Trash2Icon className="size-4" aria-hidden />
                </button>
                <div className="flex items-center">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!canSend}
                    className="rounded-e-none"
                  >
                    {pending
                      ? t("emailComposer.sending")
                      : t("emailComposer.send")}
                    <SendHorizontalIcon data-icon="inline-end" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          size="sm"
                          disabled={closed}
                          aria-label={t("emailComposer.sendOptions")}
                          className="rounded-s-none border-s border-primary-foreground/20 px-1.5"
                        />
                      }
                    >
                      <ChevronDownIcon className="size-4" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-64">
                      <DropdownMenuItem
                        disabled={!canSend}
                        onClick={() => void send()}
                      >
                        <SendHorizontalIcon aria-hidden />
                        {t("emailComposer.send")}
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled>
                        <CalendarClockIcon aria-hidden />
                        <span className="flex flex-col">
                          {t("emailComposer.sendLater")}
                          <span className="text-xs font-normal text-muted-foreground">
                            {t("emailComposer.sendLaterUnavailable")}
                          </span>
                        </span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      <InsertPickerDialog
        picker={picker}
        onClose={() => setPicker(null)}
        onInsert={insertText}
      />
    </form>
  );
}

/** The Internal comment tab: a note for the team that is never sent. */
function InternalComment({ conversationId }: { conversationId: string }) {
  const t = useTranslations("inbox");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const comment = useMutation({
    mutationFn: (body: string) =>
      client.inbox.comment({ id: conversationId, body }),
    onSuccess: (detail: ConversationDetail) => {
      queryClient.setQueryData(
        orpc.inbox.get.queryKey({ input: { id: conversationId } }),
        detail,
      );
      setDraft("");
    },
    onError: () => toast.error(t("emailComposer.commentFailed")),
  });
  const canAdd = draft.trim().length > 0 && !comment.isPending;
  return (
    <div className="flex flex-col gap-2 p-3">
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (canAdd) comment.mutate(draft.trim());
          }
        }}
        maxLength={MESSAGE_MAX_LENGTH}
        placeholder={t("emailComposer.commentPlaceholder")}
        aria-label={t("emailComposer.commentPlaceholder")}
        className="min-h-24"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("emailComposer.commentNote")}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={!canAdd}
          onClick={() => comment.mutate(draft.trim())}
        >
          {t("emailComposer.addComment")}
        </Button>
      </div>
    </div>
  );
}
