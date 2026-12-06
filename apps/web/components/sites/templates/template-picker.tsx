"use client";

import {
  Button,
  Input,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { SiteTemplatePagePayload } from "@systemcraft/shared";
import { PAGE_CATEGORIES } from "./builtin-data";
import { TemplateCard } from "./template-card";
import { freshPayload, matchesSearch } from "./template-logic";
import {
  useBuiltinTemplates,
  useSavedTemplates,
  useTemplateErrorMessage,
  type TemplateEntry,
} from "./use-templates";

export type PickedTemplate = {
  key: string;
  name: string;
  /** A payload with fresh ids, ready to become a page. */
  resolve: () => SiteTemplatePagePayload;
};

type PageEntry = Extract<TemplateEntry, { kind: "page" }>;

/**
 * Page template chooser for the create dialog: built-in and saved page
 * templates as a grid of wireframes. Reports the choice (or null) upward.
 */
export function TemplatePicker({
  onPick,
}: {
  onPick: (picked: PickedTemplate | null) => void;
}) {
  const t = useTranslations("sites");
  const errorMessage = useTemplateErrorMessage();
  const builtin = useBuiltinTemplates();
  const [origin, setOrigin] = useState("builtin");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const saved = useSavedTemplates("page", origin === "saved");

  const choose = (entry: PageEntry) => {
    setSelected(entry.key);
    onPick({
      key: entry.key,
      name: entry.name,
      resolve: () =>
        entry.source === "builtin"
          ? (builtin.build("page", entry.id) as SiteTemplatePagePayload)
          : freshPayload("page", entry.payload),
    });
  };

  // The dialog closing unmounts the picker; clear the parent's choice with it.
  useEffect(() => () => onPick(null), [onPick]);

  const visibleBuiltin = builtin.pages.filter(
    (entry): entry is PageEntry =>
      entry.kind === "page" &&
      (category === null || entry.category === category) &&
      matchesSearch(search, entry.name, entry.description),
  );
  const visibleSaved = saved.entries
    .filter((entry): entry is PageEntry => entry.kind === "page")
    .filter((entry) => matchesSearch(search, entry.name, entry.description));

  const grid = "grid gap-3 sm:grid-cols-2";

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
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
        <TabsList aria-label={t("templates.originLabel")}>
          <TabsTrigger value="builtin" className="px-3 text-xs">
            {t("templates.builtIn")}
          </TabsTrigger>
          <TabsTrigger value="saved" className="px-3 text-xs">
            {t("templates.saved.tab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="builtin" className="flex flex-col gap-3">
          <div
            role="group"
            aria-label={t("templates.categoryLabel")}
            className="flex flex-wrap gap-1"
          >
            {[null, ...PAGE_CATEGORIES].map((item) => (
              <button
                key={item ?? "all"}
                type="button"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
                className={
                  "rounded-full border px-2 py-0.5 text-[11px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50" +
                  (category === item
                    ? " border-primary bg-muted font-medium"
                    : "")
                }
              >
                {item
                  ? t(`templates.category.${item}`)
                  : t("templates.allCategories")}
              </button>
            ))}
          </div>
          {visibleBuiltin.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("templates.noMatches")}
            </p>
          ) : (
            <div className={grid}>
              {visibleBuiltin.map((entry) => (
                <TemplateCard
                  key={entry.key}
                  entry={entry}
                  pressed={selected === entry.key}
                  actionLabel={t("templates.chooseNamed", { name: entry.name })}
                  onUse={() => choose(entry)}
                />
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="saved" className="flex flex-col gap-3">
          {saved.query.isPending ? (
            <div className={grid} aria-busy>
              {[0, 1].map((item) => (
                <Skeleton key={item} className="h-40 w-full" />
              ))}
            </div>
          ) : saved.query.isError ? (
            <div className="flex flex-col items-start gap-2" role="alert">
              <p className="text-sm text-destructive">
                {errorMessage(saved.query.error)}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void saved.query.refetch()}
              >
                {t("common.tryAgain")}
              </Button>
            </div>
          ) : saved.entries.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
              {t("templates.saved.emptyCreate")}
            </p>
          ) : visibleSaved.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("templates.noMatches")}
            </p>
          ) : (
            <div className={grid}>
              {visibleSaved.map((entry) => (
                <TemplateCard
                  key={entry.key}
                  entry={entry}
                  pressed={selected === entry.key}
                  actionLabel={t("templates.chooseNamed", { name: entry.name })}
                  onUse={() => choose(entry)}
                />
              ))}
            </div>
          )}
          {saved.query.hasNextPage ? (
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              disabled={saved.query.isFetchingNextPage}
              onClick={() => void saved.query.fetchNextPage()}
            >
              {saved.query.isFetchingNextPage
                ? t("templates.loading")
                : t("templates.loadMore")}
            </Button>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
