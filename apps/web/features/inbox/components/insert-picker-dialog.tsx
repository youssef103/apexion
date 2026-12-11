"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { orpc } from "@/lib/orpc/client";

export type InsertPicker = "snippets" | "links";

const ITEM_CLASS =
  "flex w-full flex-col items-start gap-0.5 rounded-md border p-3 text-left transition-colors hover:bg-muted";

/** Picks a text snippet or a trigger link to add to a reply. Shared by every reply box. */
export function InsertPickerDialog({
  picker,
  onClose,
  onInsert,
}: {
  picker: InsertPicker | null;
  onClose: () => void;
  onInsert: (text: string) => void;
}) {
  const t = useTranslations("inbox");
  const snippets = useQuery({
    ...orpc.marketing.snippets.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: picker === "snippets",
  });
  const links = useQuery({
    ...orpc.marketing.triggerLinks.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: picker === "links",
  });
  const textSnippets =
    snippets.data?.items.filter((snippet) => snippet.type === "text") ?? [];
  const query = picker === "snippets" ? snippets : links;
  const empty =
    picker === "snippets"
      ? textSnippets.length === 0
      : !links.data?.items.length;

  return (
    <Dialog
      open={picker !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {picker === "snippets"
              ? t("composer.snippetsTitle")
              : t("composer.linksTitle")}
          </DialogTitle>
          <DialogDescription>
            {picker === "snippets"
              ? t("composer.snippetsDescription")
              : t("composer.linksDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {!empty && picker === "snippets" ? (
            textSnippets.map((snippet) => (
              <button
                key={snippet.id}
                type="button"
                onClick={() => onInsert(snippet.body)}
                className={ITEM_CLASS}
              >
                <span className="text-sm font-medium">{snippet.name}</span>
                <span className="line-clamp-2 text-xs text-muted-foreground">
                  {snippet.body}
                </span>
              </button>
            ))
          ) : !empty && picker === "links" ? (
            links.data?.items.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onInsert(link.url)}
                className={ITEM_CLASS}
              >
                <span className="text-sm font-medium">{link.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {link.url}
                </span>
              </button>
            ))
          ) : query.isError ? (
            <div className="py-6 text-center text-sm">
              <p className="text-destructive">
                {picker === "snippets"
                  ? t("composer.snippetsError")
                  : t("composer.linksError")}
              </p>
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="mt-2 text-sm font-medium underline"
              >
                {t("composer.tryAgain")}
              </button>
            </div>
          ) : query.isLoading ? (
            <LoadingRegion
              label={
                picker === "snippets"
                  ? t("composer.snippetsLoading")
                  : t("composer.linksLoading")
              }
              className="py-3"
            >
              <SkeletonRows rows={4} />
            </LoadingRegion>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {picker === "snippets"
                ? t("composer.snippetsEmpty")
                : t("composer.linksEmpty")}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
