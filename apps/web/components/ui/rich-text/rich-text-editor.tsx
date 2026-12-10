"use client";
import { useTranslations } from "next-intl";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  Redo2Icon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { IconButton } from "@systemcraft/design-system/components";
import { sanitizeHtml } from "@/lib/sites/html-sanitize";

/**
 * A controlled rich-text editor on TipTap. The value is HTML — only the
 * signed-in owner authors it, so rendering it later is a trusted-content
 * decision (see `RichTextContent`).
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
  minHeight = "6rem",
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  ariaLabel: string;
  minHeight?: string;
}) {
  const editor = useEditor(
    {
      extensions: [StarterKit],
      immediatelyRender: false,
      content: value,
      editable: true,
      editorProps: {
        attributes: {
          class: "rich-text-prose outline-none",
          "aria-label": ariaLabel,
          "data-placeholder": placeholder ?? "",
        },
      },
      onUpdate: ({ editor: current }) => {
        onChange(current.isEmpty ? "" : current.getHTML());
      },
    },
    [],
  );

  // Sync external resets (form.reset) into the editor.
  useEffect(() => {
    if (editor && value !== editor.getHTML() && !editor.isFocused) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
  }, [editor, value]);

  return (
    <div className="rounded-lg border border-input bg-transparent text-foreground transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 aria-[invalid=true]:border-destructive dark:bg-input/30">
      {editor ? <EditorToolbar editor={editor} /> : null}
      <EditorContent
        editor={editor}
        style={{ minHeight }}
        className="[&_.rich-text-prose]:px-3 [&_.rich-text-prose]:py-2 [&_.rich-text-prose]:text-sm [&_.rich-text-prose_.is-editor-empty:first-child]:before:text-muted-foreground [&_.rich-text-prose_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)] [&_.rich-text-prose_ol]:list-decimal [&_.rich-text-prose_ol]:ps-5 [&_.rich-text-prose_p]:my-1 [&_.rich-text-prose_ul]:list-disc [&_.rich-text-prose_ul]:ps-5"
      />
    </div>
  );
}

function EditorToolbar({ editor }: { editor: Editor }) {
  const t = useTranslations("crm");
  return (
    <div className="flex items-center gap-0.5 border-b px-1.5 py-1">
      <ToolbarToggle
        label={t("bold")}
        active={editor.isActive("bold")}
        disabled={!editor.can().toggleBold()}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <BoldIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("italic")}
        active={editor.isActive("italic")}
        disabled={!editor.can().toggleItalic()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <ItalicIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("underline")}
        active={editor.isActive("underline")}
        disabled={!editor.can().toggleUnderline()}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <UnderlineIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("strikethrough")}
        active={editor.isActive("strike")}
        disabled={!editor.can().toggleStrike()}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <StrikethroughIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("bulletedList")}
        active={editor.isActive("bulletList")}
        disabled={!editor.can().toggleBulletList()}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("numberedList")}
        active={editor.isActive("orderedList")}
        disabled={!editor.can().toggleOrderedList()}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrderedIcon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("undo")}
        active={false}
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2Icon aria-hidden />
      </ToolbarToggle>
      <ToolbarToggle
        label={t("redo")}
        active={false}
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2Icon aria-hidden />
      </ToolbarToggle>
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

/**
 * Renders stored editor HTML; plain backfilled text is rendered as text.
 * Stored HTML can come from any member, an import or the API, so it is
 * re-serialised through the allowlist sanitizer instead of being trusted.
 */
export function RichTextContent({ html }: { html: string }) {
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(html);
  if (!looksLikeHtml) {
    return (
      <div className="text-sm break-words whitespace-pre-wrap">{html}</div>
    );
  }
  return (
    <div
      className="rich-text-prose text-sm [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:my-1 [&_ul]:list-disc [&_ul]:ps-5"
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  );
}
