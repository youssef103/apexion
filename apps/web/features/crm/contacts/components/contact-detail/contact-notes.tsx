"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import {
  CRM_NOTE_COLORS,
  CRM_NOTE_TITLE_MAX_LENGTH,
  type CrmNote,
  type CrmNoteColor,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import {
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";
import { cn } from "@/lib/utils";

const NOTE_SWATCH: Record<CrmNoteColor, string> = {
  none: "bg-transparent ring-1 ring-foreground/20",
  red: "bg-red-500",
  orange: "bg-orange-500",
  yellow: "bg-yellow-400",
  green: "bg-green-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
  gray: "bg-gray-400",
};

const NOTE_ACCENT: Record<CrmNoteColor, string> = {
  none: "border-foreground/10",
  red: "border-red-500",
  orange: "border-orange-500",
  yellow: "border-yellow-400",
  green: "border-green-500",
  blue: "border-blue-500",
  purple: "border-purple-500",
  gray: "border-gray-400",
};

/** The contact's notes: a timeline with an add form and per-note edit/delete. */
export function ContactNotes({
  contactId,
  bare = false,
}: {
  contactId: string;
  /** Inside the utility rail the panel header already supplies the title. */
  bare?: boolean;
}) {
  const t = useTranslations("crm");
  const {
    data: { notes },
  } = useSuspenseQuery(
    orpc.crm.listContactNotes.queryOptions({ input: { contactId } }),
  );
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <section
      aria-label={t("notes")}
      className={
        bare
          ? "flex flex-col gap-3 p-3"
          : "rounded-xl bg-card ring-1 ring-foreground/10"
      }
    >
      {bare ? null : (
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-medium">{t("notes")}</h2>
        </div>
      )}
      <div className={bare ? "flex flex-col gap-3" : "flex flex-col gap-3 p-4"}>
        <AddNoteForm contactId={contactId} />
        {notes.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("noNotesYetKeepSmallDetailsAboutThisContactHere")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {notes.map((note) =>
              note.id === editingId ? (
                <li key={note.id}>
                  <NoteForm note={note} onClose={() => setEditingId(null)} />
                </li>
              ) : (
                <li key={note.id}>
                  <NoteCard note={note} onEdit={() => setEditingId(note.id)} />
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </section>
  );
}

function useInvalidateNotes() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContactNotes.key(),
    });
  };
}

function ColorPicker({
  color,
  onChange,
  disabled,
}: {
  color: CrmNoteColor;
  onChange: (color: CrmNoteColor) => void;
  disabled: boolean;
}) {
  const t = useTranslations("crm");
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="radiogroup"
      aria-label={t("noteColor")}
    >
      {CRM_NOTE_COLORS.map((entry) => (
        <button
          key={entry}
          type="button"
          role="radio"
          aria-checked={color === entry}
          disabled={disabled}
          aria-label={t("color", { entry: entry })}
          onClick={() => onChange(entry)}
          className={cn(
            "flex size-6 items-center justify-center rounded-full transition-[background-color,box-shadow,scale] duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
            NOTE_SWATCH[entry],
            color === entry &&
              "ring-2 ring-ring ring-offset-2 ring-offset-background",
          )}
        >
          {color === entry ? (
            <CheckIcon
              className="size-3.5 text-white mix-blend-difference"
              aria-hidden
            />
          ) : null}
        </button>
      ))}
    </div>
  );
}

/** Add and edit share one form shape: title, body and a color preset. */
function NoteForm({
  note,
  contactId,
  onClose,
}: {
  note: CrmNote | null;
  contactId?: string;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const invalidate = useInvalidateNotes();
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [color, setColor] = useState<CrmNoteColor>(note?.color ?? "none");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      const payload = {
        title: title.trim() === "" ? null : title.trim(),
        body: body.trim() === "" ? null : body.trim(),
        color,
      };
      if (note) {
        const [updateError] = await safe(
          client.crm.updateNote({ id: note.id, ...payload }),
        );
        if (updateError) {
          setError(
            crmErrorMessage(updateError, t("couldnTSaveThisNoteTryAgain")),
          );
          return;
        }
      } else if (contactId) {
        const [createError] = await safe(
          client.crm.createNote({ contactId, ...payload }),
        );
        if (createError) {
          setError(
            crmErrorMessage(createError, t("couldnTSaveThisNoteTryAgain")),
          );
          return;
        }
      }
      invalidate();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const empty = title.trim() === "" && body.trim() === "";

  return (
    <div className="flex flex-col gap-2.5 rounded-xl p-3 ring-1 ring-foreground/10">
      <Field>
        <FieldLabel
          htmlFor={`crm-note-title-${note?.id ?? "new"}`}
          className="sr-only"
        >
          {t("title")}
        </FieldLabel>
        <Input
          id={`crm-note-title-${note?.id ?? "new"}`}
          maxLength={CRM_NOTE_TITLE_MAX_LENGTH}
          placeholder={t("titleOptional")}
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={saving}
        />
      </Field>
      <Field>
        <FieldLabel
          htmlFor={`crm-note-body-${note?.id ?? "new"}`}
          className="sr-only"
        >
          {t("note")}
        </FieldLabel>
        <RichTextEditor
          ai="note"
          ariaLabel={t("note")}
          placeholder={t("writeANote")}
          minHeight="5rem"
          value={body}
          onChange={(html) => setBody(html)}
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ColorPicker color={color} onChange={setColor} disabled={saving} />
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={onClose}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || empty}
            onClick={() => void submit()}
          >
            {note ? t("saveChanges") : t("addNote")}
          </Button>
        </div>
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
    </div>
  );
}

function AddNoteForm({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => setOpen(true)}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />

        {t("addNote")}
      </Button>
    );
  }

  return (
    <NoteForm
      note={null}
      contactId={contactId}
      onClose={() => setOpen(false)}
    />
  );
}

function NoteCard({ note, onEdit }: { note: CrmNote; onEdit: () => void }) {
  const t = useTranslations("crm");
  const invalidate = useInvalidateNotes();
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: async () => {
      const [deleteError, result] = await safe(
        client.crm.deleteNote({ id: note.id }),
      );
      if (!result)
        throw deleteError ?? new Error(t("couldnTDeleteThisNoteTryAgain"));
      return result;
    },
    onSuccess: invalidate,
    onError: (deleteError) => {
      setError(
        crmErrorMessage(deleteError, t("couldnTDeleteThisNoteTryAgain")),
      );
    },
  });

  return (
    <article
      className={cn(
        "flex flex-col gap-1.5 rounded-xl border-s bg-muted/40 p-3",
        NOTE_ACCENT[note.color ?? "none"],
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {note.title ? (
            <p className="truncate text-sm font-medium">{note.title}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {formatDate(note.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label={`Edit note${note.title ? ` ${note.title}` : ""}`}
            variant="ghost"
            size="icon-xs"
            onClick={onEdit}
          >
            <PencilIcon aria-hidden />
          </IconButton>
          <IconButton
            label={`Delete note${note.title ? ` ${note.title}` : ""}`}
            variant="ghost"
            size="icon-xs"
            disabled={remove.isPending}
            onClick={() => {
              setError(null);
              remove.mutate();
            }}
          >
            <Trash2Icon aria-hidden />
          </IconButton>
        </div>
      </div>
      {note.body ? <RichTextContent html={note.body} /> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </article>
  );
}
