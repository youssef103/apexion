"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileTextIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import {
  CRM_NOTE_TITLE_MAX_LENGTH,
  type CrmOpportunity,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import {
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";

/**
 * Notes live on CRM contacts, so this reads the primary contact's timeline.
 * Without a primary contact there's nothing honest to show here.
 */
export function OpportunityNotesSection({
  opportunity,
}: {
  opportunity?: CrmOpportunity;
}) {
  const t = useTranslations("crm");
  const contactId = opportunity?.primaryContactId ?? null;
  const query = useQuery({
    ...orpc.crm.listContactNotes.queryOptions({
      input: { contactId: contactId ?? "" },
    }),
    enabled: contactId !== null,
  });
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notes = query.data?.notes ?? [];

  function invalidate() {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContactNotes.key(),
    });
  }

  async function addNote() {
    if (!contactId) return;
    setError(null);
    setAdding(true);
    const [addError, created] = await safe(
      client.crm.createNote({
        contactId,
        title: title.trim() === "" ? null : title.trim(),
        body: body.trim() === "" ? null : body.trim(),
        color: "none",
      }),
    );
    setAdding(false);
    if (!created) {
      setError(crmErrorMessage(addError, t("couldnTAddThisNoteTryAgain")));
      return;
    }
    setTitle("");
    setBody("");
    invalidate();
  }

  if (!contactId) {
    return (
      <section aria-label={t("notes")} className="p-4">
        <Empty className="border-foreground/10 bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noPrimaryContact")}</EmptyTitle>
            <EmptyDescription>
              {t("pickAPrimaryContactInOpportunityDetailsToSeeAndAddNotesH")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </section>
    );
  }

  return (
    <section aria-label={t("notes")} className="flex flex-col gap-4 p-4">
      <form
        className="flex flex-col gap-2.5 rounded-xl p-4 ring-1 ring-foreground/10"
        onSubmit={(event) => {
          event.preventDefault();
          if (adding || (title.trim() === "" && body.trim() === "")) return;
          void addNote();
        }}
      >
        <FieldLabel htmlFor="opportunity-note-title">
          {t("addANote")}
        </FieldLabel>
        <Field>
          <Input
            id="opportunity-note-title"
            maxLength={CRM_NOTE_TITLE_MAX_LENGTH}
            placeholder={t("titleOptional")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={adding}
          />
        </Field>
        <Field>
          <RichTextEditor
            ai="note"
            ariaLabel={t("note")}
            placeholder={t("writeANote")}
            minHeight="5rem"
            value={body}
            onChange={setBody}
          />
        </Field>
        <div className="flex items-center justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={adding || (title.trim() === "" && body.trim() === "")}
          >
            {adding ? "Adding…" : t("addNote")}
          </Button>
        </div>
        {error ? <FieldError>{error}</FieldError> : null}
      </form>

      {query.isPending ? (
        <LoadingRegion label={t("loadingNotes")}>
          <SkeletonRows rows={3} />
        </LoadingRegion>
      ) : notes.length === 0 ? (
        <Empty className="border-foreground/10 bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noNotesYet")}</EmptyTitle>
            <EmptyDescription>
              {t("keepSmallDetailsAboutThisContactHere")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {notes.map((note) => (
            <li
              key={note.id}
              className="flex flex-col gap-1.5 rounded-xl border border-foreground/10 bg-muted/40 p-3"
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
              </div>
              {note.body ? <RichTextContent html={note.body} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
