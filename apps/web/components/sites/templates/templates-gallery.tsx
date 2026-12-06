"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Input,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { BookmarkPlusIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  SiteTemplatePagePayload,
  SiteTemplateSection,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "../area/confirm-dialog";
import type { BuilderApi } from "../page-builder";
import { useBuilderView } from "../page-builder/contexts";
import { PAGE_CATEGORIES, SECTION_CATEGORIES } from "./builtin-data";
import { PageApplyDialog } from "./page-apply-dialog";
import {
  SaveTemplateDialog,
  type SaveTemplateSource,
} from "./save-template-dialog";
import { TemplateCard } from "./template-card";
import {
  freshPayload,
  isPageEmpty,
  limitFraction,
  matchesSearch,
  pagePayloadFromPage,
  payloadAsSections,
  replacePageContent,
  sectionInsertIndex,
} from "./template-logic";
import {
  useBuiltinTemplates,
  useSavedTemplates,
  useTemplateErrorMessage,
  useTemplateUsage,
  type TemplateEntry,
} from "./use-templates";

type Kind = "section" | "page";
type SectionEntry = Extract<TemplateEntry, { kind: "section" }>;
type PageEntry = Extract<TemplateEntry, { kind: "page" }>;

function LimitMeter({ enabled }: { enabled: boolean }) {
  const t = useTranslations("sites");
  const { total, limit } = useTemplateUsage(enabled);
  if (total === null || limit === null) return null;
  const fraction = limitFraction(total, limit);
  return (
    <div className="flex flex-col gap-1">
      <p
        className={cn(
          "text-[11px] text-muted-foreground",
          fraction >= 0.9 && "text-destructive",
        )}
      >
        {total >= limit
          ? t("templates.meter.full", { limit })
          : t("templates.meter.used", { total, limit })}
      </p>
      <div aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full bg-primary",
            fraction >= 0.9 && "bg-destructive",
          )}
          style={{ width: `${Math.max(2, fraction * 100)}%` }}
        />
      </div>
    </div>
  );
}

function CategoryChips({
  categories,
  value,
  onChange,
}: {
  categories: readonly string[];
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const t = useTranslations("sites");
  const chip =
    "rounded-full border px-2 py-0.5 text-[11px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <div
      role="group"
      aria-label={t("templates.categoryLabel")}
      className="flex flex-wrap gap-1"
    >
      <button
        type="button"
        aria-pressed={value === null}
        onClick={() => onChange(null)}
        className={cn(
          chip,
          value === null && "border-primary bg-muted font-medium",
        )}
      >
        {t("templates.allCategories")}
      </button>
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={value === category}
          onClick={() => onChange(value === category ? null : category)}
          className={cn(
            chip,
            value === category && "border-primary bg-muted font-medium",
          )}
        >
          {t(`templates.category.${category}`)}
        </button>
      ))}
    </div>
  );
}

function SavedList({
  kind,
  search,
  onUse,
}: {
  kind: Kind;
  search: string;
  onUse: (entry: TemplateEntry) => void;
}) {
  const t = useTranslations("sites");
  const queryClient = useQueryClient();
  const errorMessage = useTemplateErrorMessage();
  const { query, entries } = useSavedTemplates(kind, true);
  const [toDelete, setToDelete] = useState<TemplateEntry | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Card that should take focus once the delete dialog has closed.
  const focusAfterDelete = useRef<string | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => client.sites.removeTemplate({ id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.sites.listTemplates.key(),
      });
      setToDelete(null);
    },
    onError: (error) => setDeleteError(errorMessage(error)),
  });

  const visible = useMemo(
    () =>
      entries.filter((entry) =>
        matchesSearch(search, entry.name, entry.description),
      ),
    [entries, search],
  );

  let body;
  if (query.isPending) {
    body = (
      <div className="flex flex-col gap-3" aria-busy>
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-28 w-full" />
        ))}
      </div>
    );
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          {t("common.tryAgain")}
        </Button>
      </div>
    );
  } else if (entries.length === 0) {
    body = (
      <div className="flex flex-col gap-1 rounded-lg border border-dashed p-4 text-center">
        <p className="text-sm font-medium">{t("templates.saved.emptyTitle")}</p>
        <p className="text-xs text-muted-foreground">
          {t(
            kind === "section"
              ? "templates.saved.emptySection"
              : "templates.saved.emptyPage",
          )}
        </p>
      </div>
    );
  } else if (visible.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        {t("templates.noMatches")}
      </p>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        {visible.map((entry) => (
          <TemplateCard
            key={entry.key}
            entry={entry}
            actionLabel={t(
              kind === "section"
                ? "templates.insertNamed"
                : "templates.useNamed",
              { name: entry.name },
            )}
            onUse={() => onUse(entry)}
            onDelete={() => {
              setDeleteError(null);
              const at = visible.indexOf(entry);
              focusAfterDelete.current =
                (visible[at + 1] ?? visible[at - 1])?.key ?? null;
              setToDelete(entry);
            }}
          />
        ))}
        {query.hasNextPage ? (
          <Button
            size="sm"
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage
              ? t("templates.loading")
              : t("templates.loadMore")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {body}
      <ConfirmDialog
        open={toDelete !== null}
        title={t("templates.delete.title", { name: toDelete?.name ?? "" })}
        description={t("templates.delete.description")}
        confirmLabel={t("common.delete")}
        finalFocus={() => {
          // The deleted card is gone: focus its neighbour, else the search.
          const key = focusAfterDelete.current;
          const neighbour = key
            ? document.querySelector<HTMLElement>(
                `[data-template-key="${CSS.escape(key)}"] [data-template-use]`,
              )
            : null;
          return (
            neighbour ??
            document.querySelector<HTMLElement>("[data-template-search]") ??
            true
          );
        }}
        pending={remove.isPending}
        error={deleteError}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
        onClose={() => setToDelete(null)}
      />
    </>
  );
}

function KindPanel({ kind, api }: { kind: Kind; api: BuilderApi }) {
  const t = useTranslations("sites");
  const { document } = useBuilderView();
  const builtin = useBuiltinTemplates();
  const [origin, setOrigin] = useState<string>("builtin");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pending, setPending] = useState<PageEntry | null>(null);
  const [saveSource, setSaveSource] = useState<SaveTemplateSource | null>(null);
  const categories = kind === "section" ? SECTION_CATEGORIES : PAGE_CATEGORIES;

  const entries = kind === "section" ? builtin.sections : builtin.pages;
  const visible = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (category === null || entry.category === category) &&
          matchesSearch(search, entry.name, entry.description),
      ),
    [entries, category, search],
  );

  const insertSection = (entry: SectionEntry) => {
    const payload =
      entry.source === "builtin"
        ? (builtin.build("section", entry.id) as SiteTemplateSection | null)
        : freshPayload("section", entry.payload);
    if (!payload) return;
    const index = sectionInsertIndex(api.getPage(), api.getSelection());
    api.insertSections([payload], index);
    toast.success(t("templates.inserted", { name: entry.name }));
  };

  const applyPage = (entry: PageEntry, mode: "append" | "replace") => {
    const payload =
      entry.source === "builtin"
        ? (builtin.build("page", entry.id) as SiteTemplatePagePayload | null)
        : freshPayload("page", entry.payload);
    if (!payload) return;
    if (mode === "replace") {
      api.updatePage((current) => replacePageContent(current, payload));
      toast.success(t("templates.replaced", { name: entry.name }));
    } else {
      api.insertSections(payloadAsSections(payload, entry.name));
      toast.success(t("templates.appended", { name: entry.name }));
    }
    setPending(null);
  };

  const use = (entry: TemplateEntry) => {
    if (entry.kind === "section") {
      insertSection(entry);
    } else if (isPageEmpty(api.getPage())) {
      applyPage(entry, "replace");
    } else {
      setPending(entry);
    }
  };

  const openSavePage = () => {
    const page = api.getPage();
    if (!page) return;
    const { payload, report } = pagePayloadFromPage(page);
    setSaveSource({ kind: "page", payload, report });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      {kind === "page" ? (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={openSavePage}
        >
          <BookmarkPlusIcon /> {t("templates.savePage")}
        </Button>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {t("templates.saveSectionHint")}
        </p>
      )}
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          data-template-search
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("templates.searchPlaceholder")}
          aria-label={t("templates.search")}
          className="ps-7"
        />
      </div>
      <Tabs
        value={origin}
        onValueChange={(value) => setOrigin(String(value))}
        className="gap-3"
      >
        <TabsList className="w-full" aria-label={t("templates.originLabel")}>
          <TabsTrigger value="builtin" className="text-xs">
            {t("templates.builtIn")}
          </TabsTrigger>
          <TabsTrigger value="saved" className="text-xs">
            {t("templates.saved.tab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="builtin" className="flex flex-col gap-3">
          <CategoryChips
            categories={categories}
            value={category}
            onChange={setCategory}
          />
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("templates.noMatches")}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {visible.map((entry) => (
                <TemplateCard
                  key={entry.key}
                  entry={entry}
                  actionLabel={t(
                    kind === "section"
                      ? "templates.insertNamed"
                      : "templates.useNamed",
                    { name: entry.name },
                  )}
                  onUse={() => use(entry)}
                />
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            {t("templates.placeholderHint")}
          </p>
        </TabsContent>
        <TabsContent value="saved" className="flex flex-col gap-3">
          <SavedList kind={kind} search={search} onUse={use} />
          <LimitMeter enabled />
        </TabsContent>
      </Tabs>
      <PageApplyDialog
        name={pending?.name ?? ""}
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        onAppend={() => pending && applyPage(pending, "append")}
        onReplace={() => pending && applyPage(pending, "replace")}
      />
      {saveSource ? (
        <SaveTemplateDialog
          open
          onOpenChange={(open) => !open && setSaveSource(null)}
          source={saveSource}
          defaultName={api.getPage()?.name ?? ""}
          siteKind={document.kind}
          onSaved={() => {
            toast.success(t("templates.save.saved"));
            setOrigin("saved");
          }}
        />
      ) : null}
    </div>
  );
}

/** The builder's Templates tab: sections and pages, built-in and saved. */
export function TemplatesGallery({ api }: { api: BuilderApi }) {
  const t = useTranslations("sites");
  const [kind, setKind] = useState<string>("section");
  return (
    <Tabs
      value={kind}
      onValueChange={(value) => setKind(String(value))}
      className="min-h-0 flex-1 gap-0"
    >
      <div className="border-b p-2">
        <TabsList className="w-full" aria-label={t("templates.kindLabel")}>
          <TabsTrigger value="section" className="text-xs">
            {t("templates.sectionsTab")}
          </TabsTrigger>
          <TabsTrigger value="page" className="text-xs">
            {t("templates.pagesTab")}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="section" className="flex min-h-0 flex-1 flex-col">
        <KindPanel kind="section" api={api} />
      </TabsContent>
      <TabsContent value="page" className="flex min-h-0 flex-1 flex-col">
        <KindPanel kind="page" api={api} />
      </TabsContent>
    </Tabs>
  );
}
