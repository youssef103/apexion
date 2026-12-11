"use client";
import { useTranslations } from "next-intl";

import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  Redo2Icon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import { ImproveWithAi } from "@/components/ui/ai-improve/improve-with-ai";
import { MergeFieldPicker } from "@/components/ui/merge-fields";
import type { TextAiPurpose } from "@systemcraft/shared";
import {
  richValueToHtml,
  sanitizeRichHtml,
} from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";

export type RichTextEditorProps = {
  /** Stored value: editor HTML, or legacy plain text (wrapped on load). */
  value: string;
  /** Sanitized HTML; "" when the editor has no visible content. */
  onChange: (html: string) => void;
  placeholder?: string;
  /** Accessible name; ignored when `labelledBy` points at a visible label. */
  ariaLabel: string;
  labelledBy?: string;
  describedBy?: string;
  id?: string;
  minHeight?: string;
  disabled?: boolean;
  invalid?: boolean;
  onBlur?: () => void;
  /** Adds headings and quotes to the toolbar (long-form content). */
  full?: boolean;
  /** Shows the merge field picker; the token is inserted at the caret. */
  mergeFields?: boolean;
  /**
   * The stored HTML cap. An edit that would exceed it is not reported through
   * `onChange` (so a limit is never met by cutting markup) and a message shows.
   */
  maxHtmlLength?: number;
  /** Gives the caller the TipTap editor (null on unmount), e.g. to insert text at the caret. */
  onEditor?: (editor: Editor | null) => void;
  /** Runs on Ctrl/Cmd+Enter inside the editor. */
  onSubmitShortcut?: () => void;
  /** Set false where the output can't carry strikethrough (email). Default true. */
  strike?: boolean;
  /**
   * Shows "Improve with AI" in the toolbar for this kind of text. Default
   * "generic"; pass false where AI help makes no sense.
   */
  ai?: TextAiPurpose | false;
};

/**
 * The app's one rich-text editor (TipTap). The value is HTML, so anything that
 * shows or sends it must go through `RichTextContent` or the sanitizer; the
 * editor itself sanitizes what it emits.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
  labelledBy,
  describedBy,
  id,
  minHeight = "6rem",
  disabled = false,
  invalid = false,
  onBlur,
  full = false,
  mergeFields = false,
  maxHtmlLength,
  onEditor,
  onSubmitShortcut,
  strike = true,
  ai = "generic",
}: RichTextEditorProps) {
  const tr = useTranslations("common.richText");
  const [tooLong, setTooLong] = useState(false);
  const maxRef = useRef(maxHtmlLength);
  const onChangeRef = useRef(onChange);
  const onBlurRef = useRef(onBlur);
  const onEditorRef = useRef(onEditor);
  const onSubmitRef = useRef(onSubmitShortcut);
  useEffect(() => {
    onEditorRef.current = onEditor;
    onSubmitRef.current = onSubmitShortcut;
    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;
    maxRef.current = maxHtmlLength;
  });

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: full ? { levels: [2, 3] } : false,
          blockquote: full ? undefined : false,
          strike: strike ? undefined : false,
          code: false,
          codeBlock: false,
          horizontalRule: false,
          link: {
            openOnClick: false,
            autolink: true,
            HTMLAttributes: { rel: "noopener noreferrer" },
          },
        }),
      ],
      immediatelyRender: false,
      content: richValueToHtml(value),
      editable: !disabled,
      editorProps: {
        attributes: {
          class: "rich-text-prose outline-none",
          dir: "auto",
          role: "textbox",
          "aria-multiline": "true",
        },
        handleKeyDown: (_view, event) => {
          if (
            event.key === "Enter" &&
            (event.metaKey || event.ctrlKey) &&
            onSubmitRef.current
          ) {
            event.preventDefault();
            onSubmitRef.current();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: current }) => {
        const html = current.isEmpty ? "" : sanitizeRichHtml(current.getHTML());
        const over = maxRef.current !== undefined && html.length > maxRef.current;
        setTooLong(over);
        if (!over) onChangeRef.current(html);
      },
      onBlur: () => onBlurRef.current?.(),
    },
    [],
  );

  // Keep the contenteditable's ARIA state in step with the props.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const set = (name: string, next: string | undefined) => {
      if (next === undefined) dom.removeAttribute(name);
      else dom.setAttribute(name, next);
    };
    set("id", id);
    set("aria-label", labelledBy ? undefined : ariaLabel);
    set("aria-labelledby", labelledBy);
    set("aria-describedby", describedBy);
    set("aria-invalid", invalid || tooLong ? "true" : undefined);
    set("aria-disabled", disabled ? "true" : undefined);
  }, [editor, id, ariaLabel, labelledBy, describedBy, invalid, tooLong, disabled]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    onEditorRef.current?.(editor);
    return () => onEditorRef.current?.(null);
  }, [editor]);

  // Sync external resets (form.reset, conflict reload) into an idle editor.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const next = richValueToHtml(value);
    if (next !== editor.getHTML() && !(next === "" && editor.isEmpty)) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
  }, [editor, value]);

  const isEmpty = useEditorState({
    editor,
    selector: ({ editor: current }) => current?.isEmpty ?? true,
  });

  return (
    <div>
      <div
        aria-invalid={invalid || tooLong || undefined}
        className={cn(
          "rounded-lg border border-input bg-transparent text-foreground transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 aria-[invalid=true]:border-destructive dark:bg-input/30",
          disabled && "opacity-60",
        )}
      >
        {editor ? (
          <EditorToolbar
            editor={editor}
            full={full}
            strike={strike}
            disabled={disabled}
            mergeFields={mergeFields}
            ai={ai}
            onApplyAi={(html) => {
              const clean = sanitizeRichHtml(html);
              editor.chain().focus().setContent(clean, { emitUpdate: true }).run();
            }}
            aiValue={value}
          />
        ) : null}
        <div className="relative" style={{ minHeight }}>
          {isEmpty && placeholder ? (
            <span
              aria-hidden
              className="pointer-events-none absolute start-3 top-2 text-sm text-muted-foreground"
            >
              {placeholder}
            </span>
          ) : null}
          <EditorContent
            editor={editor}
            style={{ minHeight }}
            className="[&_.rich-text-prose]:min-h-[inherit] [&_.rich-text-prose]:px-3 [&_.rich-text-prose]:py-2 [&_.rich-text-prose]:text-sm [&_.rich-text-prose_a]:text-primary [&_.rich-text-prose_a]:underline [&_.rich-text-prose_blockquote]:border-s-2 [&_.rich-text-prose_blockquote]:ps-3 [&_.rich-text-prose_blockquote]:text-muted-foreground [&_.rich-text-prose_h2]:mt-3 [&_.rich-text-prose_h2]:mb-1 [&_.rich-text-prose_h2]:text-base [&_.rich-text-prose_h2]:font-semibold [&_.rich-text-prose_h3]:mt-2 [&_.rich-text-prose_h3]:mb-1 [&_.rich-text-prose_h3]:text-sm [&_.rich-text-prose_h3]:font-semibold [&_.rich-text-prose_ol]:list-decimal [&_.rich-text-prose_ol]:ps-5 [&_.rich-text-prose_p]:my-1 [&_.rich-text-prose_ul]:list-disc [&_.rich-text-prose_ul]:ps-5"
          />
        </div>
      </div>
      {tooLong ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {tr("tooLong")}
        </p>
      ) : null}
    </div>
  );
}

function EditorToolbar({
  editor,
  full,
  strike,
  disabled,
  mergeFields,
  ai,
  onApplyAi,
  aiValue,
}: {
  editor: Editor;
  ai: TextAiPurpose | false;
  onApplyAi: (html: string) => void;
  aiValue: string;
  full: boolean;
  strike: boolean;
  disabled: boolean;
  mergeFields: boolean;
}) {
  const t = useTranslations("crm");
  const tr = useTranslations("common.richText");
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState("");
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      h2: current.isActive("heading", { level: 2 }),
      h3: current.isActive("heading", { level: 3 }),
      bullets: current.isActive("bulletList"),
      numbers: current.isActive("orderedList"),
      quote: current.isActive("blockquote"),
      link: current.isActive("link"),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const openLink = () => {
    setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinkOpen((open) => !open);
  };
  const applyLink = () => {
    const href = url.trim();
    if (href) {
      const withScheme =
        /^[a-z][a-z\d+.-]*:/i.test(href) ||
        href.startsWith("/") ||
        href.startsWith("#")
          ? href
          : `https://${href}`;
      chain().extendMarkRange("link").setLink({ href: withScheme }).run();
    } else {
      chain().extendMarkRange("link").unsetLink().run();
    }
    setLinkOpen(false);
    editor.commands.focus();
  };

  return (
    <div className="border-b">
      <div
        role="toolbar"
        aria-label={tr("toolbar")}
        className="flex flex-wrap items-center gap-0.5 px-1.5 py-1"
      >
        <ToolbarToggle
          label={t("bold")}
          active={state.bold}
          disabled={disabled}
          onClick={() => chain().toggleBold().run()}
        >
          <BoldIcon aria-hidden />
        </ToolbarToggle>
        <ToolbarToggle
          label={t("italic")}
          active={state.italic}
          disabled={disabled}
          onClick={() => chain().toggleItalic().run()}
        >
          <ItalicIcon aria-hidden />
        </ToolbarToggle>
        <ToolbarToggle
          label={t("underline")}
          active={state.underline}
          disabled={disabled}
          onClick={() => chain().toggleUnderline().run()}
        >
          <UnderlineIcon aria-hidden />
        </ToolbarToggle>
        {strike ? (
          <ToolbarToggle
            label={t("strikethrough")}
            active={state.strike}
            disabled={disabled}
            onClick={() => chain().toggleStrike().run()}
          >
            <StrikethroughIcon aria-hidden />
          </ToolbarToggle>
        ) : null}
        {full ? (
          <>
            <ToolbarToggle
              label={tr("heading2")}
              active={state.h2}
              disabled={disabled}
              onClick={() => chain().toggleHeading({ level: 2 }).run()}
            >
              <Heading2Icon aria-hidden />
            </ToolbarToggle>
            <ToolbarToggle
              label={tr("heading3")}
              active={state.h3}
              disabled={disabled}
              onClick={() => chain().toggleHeading({ level: 3 }).run()}
            >
              <Heading3Icon aria-hidden />
            </ToolbarToggle>
          </>
        ) : null}
        <ToolbarToggle
          label={t("bulletedList")}
          active={state.bullets}
          disabled={disabled}
          onClick={() => chain().toggleBulletList().run()}
        >
          <ListIcon aria-hidden />
        </ToolbarToggle>
        <ToolbarToggle
          label={t("numberedList")}
          active={state.numbers}
          disabled={disabled}
          onClick={() => chain().toggleOrderedList().run()}
        >
          <ListOrderedIcon aria-hidden />
        </ToolbarToggle>
        {full ? (
          <ToolbarToggle
            label={tr("quote")}
            active={state.quote}
            disabled={disabled}
            onClick={() => chain().toggleBlockquote().run()}
          >
            <QuoteIcon aria-hidden />
          </ToolbarToggle>
        ) : null}
        <ToolbarToggle
          label={tr("link")}
          active={state.link || linkOpen}
          disabled={disabled}
          onClick={openLink}
        >
          <LinkIcon aria-hidden />
        </ToolbarToggle>
        <ToolbarToggle
          label={t("undo")}
          active={false}
          disabled={disabled || !state.canUndo}
          onClick={() => chain().undo().run()}
        >
          <Undo2Icon aria-hidden />
        </ToolbarToggle>
        <ToolbarToggle
          label={t("redo")}
          active={false}
          disabled={disabled || !state.canRedo}
          onClick={() => chain().redo().run()}
        >
          <Redo2Icon aria-hidden />
        </ToolbarToggle>
        {ai ? (
          <ImproveWithAi
            className="ms-auto"
            variant="icon"
            format="html"
            purpose={ai}
            value={richValueToHtml(aiValue)}
            disabled={disabled}
            onApply={onApplyAi}
          />
        ) : null}
        {mergeFields ? (
          <MergeFieldPicker
            className={ai ? undefined : "ms-auto"}
            disabled={disabled}
            onPick={(token) => chain().insertContent(token).run()}
          />
        ) : null}
      </div>
      {linkOpen ? (
        <form
          className="flex items-center gap-2 border-t px-2 py-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            applyLink();
          }}
        >
          <Input
            autoFocus
            dir="ltr"
            inputMode="url"
            aria-label={tr("linkUrl")}
            placeholder="https://"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <Button type="submit" size="sm">
            {url.trim() ? tr("applyLink") : tr("removeLink")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function ToolbarToggle({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton
      label={label}
      variant="ghost"
      size="icon-xs"
      disabled={disabled}
      data-active={active || undefined}
      className="data-active:bg-brand/10"
      onClick={onClick}
      type="button"
    >
      {children}
    </IconButton>
  );
}

export { RichTextContent } from "./rich-text-content";
