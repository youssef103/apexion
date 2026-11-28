"use client";

import { useTranslations } from "next-intl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@systemcraft/design-system/ui/accordion";
import { Badge } from "@systemcraft/design-system/ui/badge";
import { Button } from "@systemcraft/design-system/ui/button";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/ui/sheet";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/ui/tabs";
import {
  LayoutGridIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  RECOMMENDED_WIDGET_KEYS,
  THEME_OPTIONS,
  WIDGET_CATEGORIES,
} from "@/lib/reports/catalog";
import type { WidgetCatalogItem } from "@/lib/reports/types";
import { cn } from "@/lib/utils";

export type WidgetPickerProps = {
  open: boolean;
  onClose: () => void;
  onAdd: (key: string) => void;
};

type SubTab = "built-in" | "custom" | "elements";
type SourceFilter = "all" | "live" | "unavailable";

const getSubTabs = (
  t: (key: string) => string,
): readonly { value: SubTab; label: string }[] => [
  { value: "built-in", label: t("widget.builtIn") },
  { value: "custom", label: t("widget.customMetrics") },
  { value: "elements", label: t("widget.elements") },
];

const customMetricKeys = [
  "contacts.count",
  "opportunities.open-count",
  "analytics.funnel-views",
  "analytics.opt-ins",
  "conversations.count",
  "general.total-appointments",
];

const elementKeys = [
  "general.logo",
  "general.overview",
  "general.activity",
  "visitors.summary",
  "calls.summary",
  "conversations.summary",
];

function matches(item: WidgetCatalogItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return (
    item.label.toLowerCase().includes(needle) ||
    item.description.toLowerCase().includes(needle) ||
    item.key.toLowerCase().includes(needle)
  );
}

function passesFilter(item: WidgetCatalogItem, filter: SourceFilter): boolean {
  if (filter === "live") return item.available === true;
  if (filter === "unavailable") return item.available !== true;
  return true;
}

function WidgetTile({
  item,
  compact,
  onAdd,
}: {
  item: WidgetCatalogItem;
  compact: boolean;
  onAdd: (key: string) => void;
}) {
  const t = useTranslations("reports");
  return (
    <button
      type="button"
      onClick={() => onAdd(item.key)}
      className={cn(
        "group focus-visible:border-eing flex w-full min-w-0 items-center gap-3 rounded-lg border border-border/70 bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
        compact && "p-2",
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">
        <PlusIcon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{item.label}</span>
          {item.available ? (
            <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              {t("common.liveData")}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {item.description}
        </span>
      </span>
    </button>
  );
}

/** The full GHL-style widget catalog panel. */
export function WidgetPicker({ open, onClose, onAdd }: WidgetPickerProps) {
  const t = useTranslations("reports");
  const subTabs = getSubTabs(t);
  const [section, setSection] = useState("widget");
  const [subTab, setSubTab] = useState<SubTab>("built-in");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [expanded, setExpanded] = useState<string[]>(["General", "Contacts"]);

  const filtering = query.trim() !== "" || filter !== "all";
  const visibleCategories = useMemo(
    () =>
      WIDGET_CATEGORIES.map((category) => ({
        ...category,
        widgets: category.widgets.filter(
          (item) => matches(item, query) && passesFilter(item, filter),
        ),
      })).filter((category) => category.widgets.length > 0),
    [query, filter],
  );

  const resultCount = visibleCategories.reduce(
    (sum, category) => sum + category.widgets.length,
    0,
  );

  const keysForTab =
    subTab === "custom"
      ? customMetricKeys
      : subTab === "elements"
        ? elementKeys
        : null;

  const flatItems = keysForTab
    ?.map((key) => {
      for (const category of WIDGET_CATEGORIES) {
        const item = category.widgets.find((widget) => widget.key === key);
        if (item) return item;
      }
      return null;
    })
    .filter((item): item is WidgetCatalogItem => item !== null)
    .filter((item) => matches(item, query) && passesFilter(item, filter));

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-2xl"
        showCloseButton
      >
        <SheetHeader className="border-b px-5 py-4 pe-12">
          <SheetTitle>{t("widget.pickerTitle")}</SheetTitle>
          <SheetDescription>{t("widget.pickerDescription")}</SheetDescription>
        </SheetHeader>

        <Tabs
          value={section}
          onValueChange={(value) => setSection(String(value))}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="mx-5 mt-3">
            <TabsTrigger value="widget">{t("common.widget")}</TabsTrigger>
            <TabsTrigger value="themes">{t("common.themes")}</TabsTrigger>
          </TabsList>

          <TabsContent
            value="widget"
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 py-4"
          >
            <div className="flex flex-wrap items-center gap-1 border-b pb-3">
              {subTabs.map((tab) => (
                <Button
                  key={tab.value}
                  type="button"
                  size="sm"
                  variant={subTab === tab.value ? "secondary" : "ghost"}
                  onClick={() => setSubTab(tab.value)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-48 flex-1">
                <SearchIcon
                  className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("widget.searchWidgets")}
                  aria-label={t("widget.searchWidgets")}
                  className="ps-8"
                />
              </div>
              <div className="flex items-center rounded-lg border p-0.5">
                <Button
                  type="button"
                  size="icon-sm"
                  variant={view === "grid" ? "secondary" : "ghost"}
                  aria-label={t("widget.galleryView")}
                  aria-pressed={view === "grid"}
                  onClick={() => setView("grid")}
                >
                  <LayoutGridIcon className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant={view === "list" ? "secondary" : "ghost"}
                  aria-label={t("widget.listView")}
                  aria-pressed={view === "list"}
                  onClick={() => setView("list")}
                >
                  <ListIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <Select
                value={filter}
                items={[
                  { value: "all", label: t("widget.allWidgets") },
                  { value: "live", label: t("common.liveData") },
                  { value: "unavailable", label: t("common.needsSource") },
                ]}
                onValueChange={(value) =>
                  setFilter(String(value) as SourceFilter)
                }
              >
                <SelectTrigger
                  aria-label={t("widget.filterWidgets")}
                  className="w-36"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("widget.allWidgets")}</SelectItem>
                  <SelectItem value="live">{t("common.liveData")}</SelectItem>
                  <SelectItem value="unavailable">
                    {t("common.needsSource")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pe-1">
              {subTab === "built-in" ? (
                <>
                  <section className="mb-4">
                    <h3 className="mb-2 text-sm font-medium">
                      {t("widget.recommended")}
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {RECOMMENDED_WIDGET_KEYS.map((key) => {
                        const item = WIDGET_CATEGORIES.flatMap(
                          (category) => category.widgets,
                        ).find((widget) => widget.key === key);
                        if (!item || !matches(item, query)) return null;
                        return (
                          <WidgetTile
                            key={key}
                            item={item}
                            compact
                            onAdd={onAdd}
                          />
                        );
                      })}
                    </div>
                  </section>

                  <Accordion
                    multiple
                    value={expanded}
                    onValueChange={(value) => setExpanded(value.map(String))}
                  >
                    {visibleCategories.map((category) => (
                      <AccordionItem key={category.name} value={category.name}>
                        <AccordionTrigger className="hover:no-underline">
                          <span className="flex w-full items-center gap-2">
                            <span>{category.name}</span>
                            <Badge variant="secondary" className="ms-auto">
                              {filtering
                                ? category.widgets.length
                                : category.count}
                            </Badge>
                          </span>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div
                            className={cn(
                              "gap-2 pt-1",
                              view === "grid"
                                ? "grid grid-cols-1 sm:grid-cols-2"
                                : "flex flex-col",
                            )}
                          >
                            {category.widgets.map((item) => (
                              <WidgetTile
                                key={item.key}
                                item={item}
                                compact={view === "list"}
                                onAdd={onAdd}
                              />
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                  {visibleCategories.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      {t("widget.noMatch")}
                    </p>
                  ) : null}

                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 w-full justify-start"
                    onClick={() => setSubTab("custom")}
                  >
                    <SparklesIcon className="size-4" aria-hidden="true" />
                    {t("widget.exploreCustom")}
                  </Button>
                </>
              ) : (
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">
                    {subTab === "custom"
                      ? t("widget.customMetrics")
                      : t("widget.elements")}
                  </h3>
                  {flatItems && flatItems.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {flatItems.map((item) => (
                        <WidgetTile
                          key={item.key}
                          item={item}
                          compact
                          onAdd={onAdd}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      {t("widget.nothingMatches")}
                    </p>
                  )}
                  {subTab === "custom" ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("widget.customMetricsHint")}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="themes" className="px-5 py-4">
            <h3 className="text-sm font-medium">{t("widget.widgetColors")}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("widget.themesPickerHint")}
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {THEME_OPTIONS.map((option) => (
                <div
                  key={option.name}
                  className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <span
                    className="size-4 rounded-full border"
                    style={{ backgroundColor: option.color }}
                    aria-hidden="true"
                  />
                  {option.label}
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>

        <SheetFooter className="border-t px-5 py-3">
          <p className="text-xs text-muted-foreground">
            {resultCount} widgets available in this view
          </p>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
