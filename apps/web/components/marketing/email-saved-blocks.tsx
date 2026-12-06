"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import {
  decodeEmailTemplateDocument,
  encodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  type EmailTemplateBlock,
} from "@systemcraft/shared";
import { BookmarkIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { client, orpc } from "@/lib/orpc/client";

/**
 * Reusable blocks are stored as ordinary `email` snippets. The body is the same
 * marker-plus-HTML format templates use, so the Snippets screen previews them
 * and we can decode them back into blocks. They are found by searching the
 * snippet bodies for the marker (the list endpoint has no body-type filter).
 *
 * Constraints inherited from snippets: the body is capped at 20,000 characters
 * and email snippets require a subject, so we reuse the block name as subject.
 */
const SNIPPET_BODY_LIMIT = 20_000;
const MARKER_SEARCH = "systemcraft-blocks:v1";

export function encodeSavedBlock(blocks: EmailTemplateBlock[]): string {
  const document = { version: 1 as const, blocks };
  return encodeEmailTemplateDocument(
    renderEmailTemplateBlocks(document),
    document,
  );
}

export function SaveBlockDialog({
  open,
  onOpenChange,
  blocks,
  defaultName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  blocks: EmailTemplateBlock[];
  defaultName: string;
}) {
  const t = useTranslations("marketing");
  const queryClient = useQueryClient();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);

  const body = useMemo(() => encodeSavedBlock(blocks), [blocks]);
  const tooLarge = body.length > SNIPPET_BODY_LIMIT;

  const save = useMutation({
    mutationFn: () =>
      client.marketing.snippets.create({
        name: name.trim(),
        subject: name.trim().slice(0, 160),
        body,
        type: "email",
        folderId: null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.snippets.key(),
      });
      onOpenChange(false);
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : t("common.somethingWrong")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("emails.builder.saveBlockTitle")}</DialogTitle>
          <DialogDescription>
            {t("emails.builder.saveBlockHint")}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel>{t("emails.builder.saveBlockName")}</FieldLabel>
          <Input
            value={name}
            maxLength={120}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {tooLarge ? (
          <p role="alert" className="text-sm text-destructive">
            {t("emails.builder.saveBlockTooLarge")}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!name.trim() || tooLarge || save.isPending}
            onClick={() => {
              setError(null);
              save.mutate();
            }}
          >
            {t("emails.builder.saveBlockConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SavedBlocksDialog({
  open,
  onOpenChange,
  onInsert,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInsert: (blocks: EmailTemplateBlock[]) => void;
}) {
  const t = useTranslations("marketing");
  const query = useQuery({
    ...orpc.marketing.snippets.list.queryOptions({
      input: { page: 1, pageSize: 100, search: MARKER_SEARCH },
    }),
    enabled: open,
  });
  const entries = useMemo(
    () =>
      (query.data?.items ?? []).flatMap((snippet) => {
        if (snippet.type !== "email") return [];
        const document = decodeEmailTemplateDocument(snippet.body);
        return document && document.blocks.length > 0
          ? [{ id: snippet.id, name: snippet.name, blocks: document.blocks }]
          : [];
      }),
    [query.data],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("emails.builder.savedBlocksTitle")}</DialogTitle>
          <DialogDescription>
            {t("emails.builder.savedBlocksDescription")}
          </DialogDescription>
        </DialogHeader>
        {query.isPending ? (
          <p className="text-sm text-muted-foreground">
            {t("emails.builder.loading")}
          </p>
        ) : query.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {t("common.somethingWrong")}
          </p>
        ) : entries.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            {t("emails.builder.savedBlocksEmpty")}
          </p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {entries.map((entry) => (
              <li key={entry.id}>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    onInsert(entry.blocks);
                    onOpenChange(false);
                  }}
                >
                  <BookmarkIcon className="size-4" />
                  <span className="truncate">{entry.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
