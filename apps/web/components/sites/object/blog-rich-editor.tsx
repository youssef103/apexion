"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button, IconButton, Input } from "@systemcraft/design-system/components";
import {
  BoldIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  QuoteIcon,
  Redo2Icon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

const PROSE =
  "[&_.ProseMirror]:min-h-[inherit] [&_.ProseMirror]:px-4 [&_.ProseMirror]:py-3 [&_.ProseMirror]:text-[0.95rem] [&_.ProseMirror]:leading-7 [&_.ProseMirror]:outline-none " +
  "[&_.ProseMirror_p]:my-2 [&_.ProseMirror_h2]:mt-6 [&_.ProseMirror_h2]:mb-2 [&_.ProseMirror_h2]:text-xl [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h2]:tracking-tight " +
  "[&_.ProseMirror_h3]:mt-5 [&_.ProseMirror_h3]:mb-1.5 [&_.ProseMirror_h3]:text-lg [&_.ProseMirror_h3]:font-semibold " +
  "[&_.ProseMirror_ul]:my-2 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:ps-6 [&_.ProseMirror_ol]:my-2 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:ps-6 " +
  "[&_.ProseMirror_blockquote]:my-3 [&_.ProseMirror_blockquote]:border-s-2 [&_.ProseMirror_blockquote]:ps-4 [&_.ProseMirror_blockquote]:text-muted-foreground " +
  "[&_.ProseMirror_hr]:my-6 [&_.ProseMirror_hr]:border-border [&_.ProseMirror_a]:text-primary [&_.ProseMirror_a]:underline " +
  "[&_.ProseMirror_.is-editor-empty:first-child]:before:pointer-events-none [&_.ProseMirror_.is-editor-empty:first-child]:before:float-start [&_.ProseMirror_.is-editor-empty:first-child]:before:h-0 [&_.ProseMirror_.is-editor-empty:first-child]:before:text-muted-foreground [&_.ProseMirror_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]";

function Tool({
  label,
  active = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton
      label={label}
      size="icon-xs"
      aria-pressed={active}
      disabled={disabled}
      data-active={active || undefined}
      className="data-active:bg-brand/10"
      onClick={onClick}
    >
      {children}
    </IconButton>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const t = useTranslations("sites");
  const tc = useTranslations("crm");
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState("");
  const chain = () => editor.chain().focus();
  // Tiptap 3 does not re-render on every transaction; subscribe to what the toolbar shows.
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

  const openLink = () => {
    setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinkOpen((open) => !open);
  };
  const applyLink = () => {
    const href = url.trim();
    if (href) {
      const withScheme = /^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith("/") || href.startsWith("#")
        ? href
        : `https://${href}`;
      chain().extendMarkRange("link").setLink({ href: withScheme }).run();
    } else {
      chain().extendMarkRange("link").unsetLink().run();
    }
    setLinkOpen(false);
  };

  return (
    <div className="border-b">
      <div role="toolbar" aria-label={t("blog.editor.toolbar")} className="flex flex-wrap items-center gap-0.5 px-1.5 py-1">
        <Tool label={tc("bold")} active={state.bold} onClick={() => chain().toggleBold().run()}>
          <BoldIcon aria-hidden />
        </Tool>
        <Tool label={tc("italic")} active={state.italic} onClick={() => chain().toggleItalic().run()}>
          <ItalicIcon aria-hidden />
        </Tool>
        <Tool label={tc("underline")} active={state.underline} onClick={() => chain().toggleUnderline().run()}>
          <UnderlineIcon aria-hidden />
        </Tool>
        <Tool label={tc("strikethrough")} active={state.strike} onClick={() => chain().toggleStrike().run()}>
          <StrikethroughIcon aria-hidden />
        </Tool>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        <Tool label={t("blog.editor.heading2")} active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          <Heading2Icon aria-hidden />
        </Tool>
        <Tool label={t("blog.editor.heading3")} active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <Heading3Icon aria-hidden />
        </Tool>
        <Tool label={tc("bulletedList")} active={state.bullets} onClick={() => chain().toggleBulletList().run()}>
          <ListIcon aria-hidden />
        </Tool>
        <Tool label={tc("numberedList")} active={state.numbers} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrderedIcon aria-hidden />
        </Tool>
        <Tool label={t("blog.editor.quote")} active={state.quote} onClick={() => chain().toggleBlockquote().run()}>
          <QuoteIcon aria-hidden />
        </Tool>
        <Tool label={t("blog.editor.link")} active={state.link || linkOpen} onClick={openLink}>
          <LinkIcon aria-hidden />
        </Tool>
        <Tool label={t("blog.editor.divider")} onClick={() => chain().setHorizontalRule().run()}>
          <MinusIcon aria-hidden />
        </Tool>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        <Tool label={tc("undo")} disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <Undo2Icon aria-hidden />
        </Tool>
        <Tool label={tc("redo")} disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <Redo2Icon aria-hidden />
        </Tool>
      </div>
      {linkOpen ? (
        <form
          className="flex items-center gap-2 border-t px-2 py-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <Input
            autoFocus
            dir="ltr"
            inputMode="url"
            aria-label={t("blog.editor.linkUrl")}
            placeholder="https://"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <Button type="submit" size="sm">
            {url.trim() ? t("blog.editor.applyLink") : t("blog.editor.removeLink")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setLinkOpen(false)}>
            {t("common.cancel")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

/** Long-form writing surface: headings, quotes, links and dividers on top of the basics. */
export function BlogRichEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
  minHeight = "24rem",
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder: string;
  ariaLabel: string;
  minHeight?: string;
}) {
  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          link: {
            openOnClick: false,
            autolink: true,
            HTMLAttributes: { rel: "noopener noreferrer" },
          },
        }),
      ],
      content: value,
      editorProps: {
        attributes: {
          dir: "auto",
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": ariaLabel,
          "data-placeholder": placeholder,
        },
      },
      onUpdate: ({ editor: current }) => {
        onChange(current.isEmpty ? "" : current.getHTML());
      },
    },
    [],
  );

  // Adopt external changes (undo at document level, conflict reload) while the editor is idle.
  useEffect(() => {
    if (editor && value !== editor.getHTML() && !editor.isFocused && !(value === "" && editor.isEmpty)) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
  }, [editor, value]);

  return (
    <div className="rounded-lg border border-input bg-transparent text-foreground transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
      {editor ? <Toolbar editor={editor} /> : null}
      <div style={{ minHeight }} className={PROSE}>
        <EditorContent editor={editor} style={{ minHeight: "inherit" }} />
      </div>
    </div>
  );
}
