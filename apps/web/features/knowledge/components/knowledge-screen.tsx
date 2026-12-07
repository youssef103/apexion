"use client";

import { useTranslations } from "next-intl";

import { type KnowledgeBaseRecord, type Source } from "@systemcraft/shared";
import { GapWarning } from "./gap-warning";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useMemo, useState } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@systemcraft/design-system/components";
import { IconButton } from "@systemcraft/design-system/components";
import { routes } from "@/lib/routes";
import { client, orpc } from "@/lib/orpc/client";
import { KnowledgeBaseDialog } from "./knowledge-base-dialog";
import { RetrievalTestPanel } from "./retrieval-test-panel";
import {
  failureMessage,
  formatUpdated,
  invalidateKnowledge,
  MAX_KNOWLEDGE_BASES,
} from "./parity-helpers";

type SortOrder = "updated" | "name" | "sources";

function baseHref(id: string): string {
  return `${routes.knowledge}/${encodeURIComponent(id)}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function DeleteBaseDialog({
  base,
  open,
  onOpenChange,
}: {
  base: KnowledgeBaseRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => {
      if (!base) return;
      const [error] = await safe(
        client.knowledgeParity.deleteBase({ id: base.id }),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateKnowledge(queryClient, base?.id);
      onOpenChange(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (remove.isPending) return;
        if (next) remove.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">
            Delete this knowledge base?
          </DialogTitle>
          <DialogDescription className="break-words">
            The agent stops using{" "}
            <span className="font-medium text-foreground">{base?.name}</span>{" "}
            and its sources right away. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        {remove.isError ? (
          <FieldError>
            {failureMessage(
              remove.error,
              "Couldn't delete this knowledge base.",
            )}
          </FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={remove.isPending}
          >
            Cancel
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BaseCard({
  base,
  sources,
  onEdit,
  onDelete,
}: {
  base: KnowledgeBaseRecord;
  sources: readonly Source[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const ownSources = sources.filter(
    (source) => source.knowledgeBaseId === base.id,
  );
  return (
    <li className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-[box-shadow] duration-150 ease-out-expo hover:shadow-soft motion-reduce:transition-none">
      <div className="flex items-start justify-between gap-2">
        <Link
          href={baseHref(base.id)}
          className="min-w-0 rounded-sm text-base font-semibold tracking-[-0.01em] underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {base.name}
        </Link>
        <span className="flex shrink-0 items-center gap-0.5">
          <GapWarning count={base.gapCount} subject="this knowledge base" />
          <IconButton label="Edit knowledge base" onClick={onEdit}>
            <PencilIcon aria-hidden />
          </IconButton>
          <IconButton label="Delete knowledge base" onClick={onDelete}>
            <Trash2Icon aria-hidden />
          </IconButton>
        </span>
      </div>
      <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">
        {base.description || "No description yet."}
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <BookOpenIcon className="size-3.5" aria-hidden />
          {plural(ownSources.length, "source", "sources")}
        </span>
        <span aria-hidden>·</span>
        <span className="flex items-center gap-1.5">
          <MessageCircleQuestionIcon className="size-3.5" aria-hidden />
          {plural(
            base.suggestedQuestions.length,
            "suggested question",
            "suggested questions",
          )}
        </span>
        <span className="ml-auto tabular-nums">
          Updated {formatUpdated(base.updatedAt)}
        </span>
      </div>
    </li>
  );
}

export function KnowledgeScreen() {
  const tA11y = useTranslations("a11y");
  const basesQuery = useQuery(orpc.knowledgeParity.listBases.queryOptions());
  const sourcesQuery = useQuery(orpc.knowledge.get.queryOptions());
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOrder>("updated");
  const [dialog, setDialog] = useState<{
    kind: "create" | "edit";
    base: KnowledgeBaseRecord | null;
  } | null>(null);
  const [deleting, setDeleting] = useState<KnowledgeBaseRecord | null>(null);

  const bases = useMemo(() => basesQuery.data ?? [], [basesQuery.data]);
  const sources = useMemo(
    () => sourcesQuery.data?.sources ?? [],
    [sourcesQuery.data],
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const source of sources) {
      if (source.knowledgeBaseId) {
        map.set(
          source.knowledgeBaseId,
          (map.get(source.knowledgeBaseId) ?? 0) + 1,
        );
      }
    }
    return map;
  }, [sources]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = bases.filter((base) => {
      if (!needle) return true;
      return (
        base.name.toLowerCase().includes(needle) ||
        (base.description ?? "").toLowerCase().includes(needle)
      );
    });
    switch (sort) {
      case "name":
        return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
      case "sources":
        return [...filtered].sort(
          (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0),
        );
      case "updated":
        return [...filtered].sort(
          (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
        );
      default: {
        const unreachable: never = sort;
        return unreachable;
      }
    }
  }, [bases, counts, search, sort]);

  const atQuota = bases.length >= MAX_KNOWLEDGE_BASES;

  return (
    <div className="flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex max-w-xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            Knowledge bases
          </h1>
          <p className="text-sm text-muted-foreground">
            Give each website its own set of sources, so the agent answers from
            the right knowledge.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button
            type="button"
            disabled={atQuota}
            onClick={() => setDialog({ kind: "create", base: null })}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            New knowledge base
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {bases.length} / {MAX_KNOWLEDGE_BASES} knowledge bases
          </span>
        </div>
      </div>

      {basesQuery.isError ? (
        <FieldError>
          {failureMessage(
            basesQuery.error,
            "Couldn't load the knowledge bases. Try again.",
          )}
        </FieldError>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search knowledge bases"
            aria-label={tA11y("searchKnowledgeBases")}
            className="pl-8"
          />
        </div>
        <Select
          value={sort}
          onValueChange={(value) => setSort(value as SortOrder)}
        >
          <SelectTrigger
            aria-label={tA11y("sortKnowledgeBases")}
            className="w-44"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="updated">Last updated</SelectItem>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="sources">Most sources</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {basesQuery.isPending ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2].map((index) => (
            <li
              key={index}
              className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
            >
              <Skeleton className="h-5 w-2/5" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </li>
          ))}
        </ul>
      ) : visible.length === 0 ? (
        <Empty className="py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {search.trim()
                ? "No knowledge bases match"
                : "No knowledge bases yet"}
            </EmptyTitle>
            <EmptyDescription>
              {search.trim()
                ? "Try a different search."
                : "Create one to start teaching the agent what your business knows."}
            </EmptyDescription>
          </EmptyHeader>
          {!search.trim() ? (
            <Button
              type="button"
              onClick={() => setDialog({ kind: "create", base: null })}
            >
              <PlusIcon data-icon="inline-start" aria-hidden />
              New knowledge base
            </Button>
          ) : null}
        </Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((base) => (
            <BaseCard
              key={base.id}
              base={base}
              sources={sources}
              onEdit={() => setDialog({ kind: "edit", base })}
              onDelete={() => setDeleting(base)}
            />
          ))}
        </ul>
      )}

      <RetrievalTestPanel bases={bases} sources={sources} />

      <KnowledgeBaseDialog
        open={dialog !== null}
        base={dialog?.base ?? null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <DeleteBaseDialog
        base={deleting}
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      />
    </div>
  );
}
