"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  richTextSourceSchema,
  type RichTextSourceInput,
  type Source,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BoldIcon,
  CodeIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  Loader2Icon,
} from "lucide-react";
import { type MouseEvent, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { IconButton } from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

const SAVE_FAILED = "Couldn't save this page. Try again.";

const ALLOWED_TAGS: Record<string, string> = {
  B: "strong",
  STRONG: "strong",
  I: "em",
  EM: "em",
  U: "u",
  P: "p",
  DIV: "p",
  BR: "br",
  UL: "ul",
  OL: "ol",
  LI: "li",
  A: "a",
  CODE: "code",
  PRE: "pre",
};

function escapeText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeAttribute(value: string): string {
  return escapeText(value).replaceAll('"', "&quot;");
}

function serialize(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeText(node.textContent ?? "");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const element = node as Element;
  const inner = Array.from(element.childNodes).map(serialize).join("");
  const tag = ALLOWED_TAGS[element.tagName];
  if (!tag) return inner;
  if (tag === "br") return "<br>";
  if (tag === "a") {
    const href = element.getAttribute("href") ?? "";
    if (!/^https?:\/\//i.test(href)) return inner;
    return `<a href="${escapeAttribute(href)}" rel="noopener noreferrer" target="_blank">${inner}</a>`;
  }
  return `<${tag}>${inner}</${tag}>`;
}

/** Only the toolbar's formatting survives; scripts and event handlers never do. */
function sanitizeHtml(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const document = new DOMParser().parseFromString(html, "text/html");
  return Array.from(document.body.childNodes).map(serialize).join("");
}

function Toolbar({
  onCommand,
  onLink,
  onCode,
}: {
  onCommand: (command: string) => void;
  onLink: () => void;
  onCode: () => void;
}) {
  const keepSelection = (action: () => void) => ({
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    onClick: action,
  });
  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-input bg-muted/40 p-1">
      <IconButton label="Bold" {...keepSelection(() => onCommand("bold"))}>
        <BoldIcon aria-hidden />
      </IconButton>
      <IconButton label="Italic" {...keepSelection(() => onCommand("italic"))}>
        <ItalicIcon aria-hidden />
      </IconButton>
      <IconButton
        label="Bullet list"
        {...keepSelection(() => onCommand("insertUnorderedList"))}
      >
        <ListIcon aria-hidden />
      </IconButton>
      <IconButton
        label="Numbered list"
        {...keepSelection(() => onCommand("insertOrderedList"))}
      >
        <ListOrderedIcon aria-hidden />
      </IconButton>
      <IconButton label="Link" {...keepSelection(onLink)}>
        <LinkIcon aria-hidden />
      </IconButton>
      <IconButton label="Code" {...keepSelection(onCode)}>
        <CodeIcon aria-hidden />
      </IconButton>
    </div>
  );
}

/** Adds or edits an HTML page, written with a small formatting toolbar. */
export function RichTextSourceDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
  source,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
  source?: Source | null;
}) {
  const editing = source !== null && source !== undefined;
  const queryClient = useQueryClient();
  const editorRef = useRef<HTMLDivElement>(null);
  const form = useForm<RichTextSourceInput>({
    resolver: zodResolver(richTextSourceSchema),
    defaultValues: { knowledgeBaseId, title: "", html: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const detail = useQuery({
    ...orpc.knowledge.getSource.queryOptions({
      input: { id: source?.id ?? "" },
    }),
    enabled: editing && open,
  });

  useEffect(() => {
    if (!open) return;
    const html = editing ? sanitizeHtml(detail.data?.text ?? "") : "";
    form.reset({
      knowledgeBaseId,
      title: source?.name ?? "",
      html,
    });
    if (editorRef.current) editorRef.current.innerHTML = html;
  }, [open, knowledgeBaseId, source, editing, detail.data, form]);

  function runCommand(command: string) {
    editorRef.current?.focus();
    document.execCommand(command);
    form.setValue("html", editorRef.current?.innerHTML ?? "", {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

  function addLink() {
    const selected = window.getSelection()?.toString() ?? "";
    const input = window.prompt("Link address (https://…)", "https://");
    if (!input || !/^https?:\/\//i.test(input)) return;
    editorRef.current?.focus();
    const label = selected || input;
    document.execCommand(
      "insertHTML",
      false,
      `<a href="${escapeAttribute(input)}">${escapeText(label)}</a>`,
    );
    form.setValue("html", editorRef.current?.innerHTML ?? "", {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

  function addCode() {
    const selected = window.getSelection()?.toString() ?? "";
    if (!selected) return;
    editorRef.current?.focus();
    document.execCommand(
      "insertHTML",
      false,
      `<code>${escapeText(selected)}</code>`,
    );
    form.setValue("html", editorRef.current?.innerHTML ?? "", {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

  const save = useMutation({
    mutationFn: async (values: RichTextSourceInput) => {
      const html = sanitizeHtml(values.html);
      const [error, result] = editing
        ? await safe(
            client.knowledgeParity.updateRichText({
              id: source.id,
              knowledgeBaseId: values.knowledgeBaseId,
              title: values.title,
              html,
            }),
          )
        : await safe(
            client.knowledgeParity.createRichText({
              knowledgeBaseId: values.knowledgeBaseId,
              title: values.title,
              html,
            }),
          );
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      invalidateKnowledge(queryClient, knowledgeBaseId);
      form.reset();
      onOpenChange(false);
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    save.reset();
    await save.mutateAsync(values).catch((error: unknown) => {
      form.setError("root", { message: failureMessage(error, SAVE_FAILED) });
    });
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (save.isPending) return;
        if (next) save.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit rich text" : "Add rich text"}
          </DialogTitle>
          <DialogDescription>
            Write a page the agent can answer from. Only the formatting in this
            toolbar is kept.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <Field data-invalid={!!errors.title}>
            <FieldLabel htmlFor="rich-text-title">Title</FieldLabel>
            <Input
              id="rich-text-title"
              size="lg"
              placeholder="Returns and refunds"
              aria-invalid={!!errors.title}
              {...form.register("title")}
            />
            <FieldError errors={[errors.title]} />
          </Field>
          <Field
            data-invalid={!!errors.html}
            className="flex min-h-0 flex-1 flex-col"
          >
            <FieldLabel htmlFor="rich-text-editor">Content</FieldLabel>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg ring-1 ring-foreground/10 focus-within:ring-2 focus-within:ring-ring/50">
              <Toolbar
                onCommand={runCommand}
                onLink={addLink}
                onCode={addCode}
              />
              <div
                id="rich-text-editor"
                ref={editorRef}
                role="textbox"
                aria-multiline="true"
                aria-invalid={!!errors.html}
                contentEditable
                suppressContentEditableWarning
                onInput={(event) =>
                  form.setValue("html", event.currentTarget.innerHTML, {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
                className="min-h-56 flex-1 overflow-y-auto rounded-sm p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
              />
            </div>
            <FieldError errors={[errors.html]} />
          </Field>
          <FieldError errors={[errors.root]} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isSubmitting || save.isPending}>
              {isSubmitting || save.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              {editing ? "Save" : "Add page"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
