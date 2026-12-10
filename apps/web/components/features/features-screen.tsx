"use client";

import {
  featureCatalog,
  featureCategories,
  featureMessageKey,
  locationFeatureSchema,
  previewLocationFeatureChanges,
  type LocationFeatureChange,
  type LocationFeatureId,
} from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/components";
import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DisableDialog, type PendingDisable } from "./disable-dialog";
import { FeatureCard } from "./feature-card";
import {
  featureStatus,
  searchEntries,
  type FeatureStatus,
  type PolicyView,
} from "./feature-policy-model";
import { useFeaturePolicy } from "./use-feature-policy";

type Filter = "all" | "on" | "off" | "blocked";
const FILTERS: readonly Filter[] = ["all", "on", "off", "blocked"];

function inFilter(filter: Filter, status: FeatureStatus): boolean {
  switch (filter) {
    case "all":
      return true;
    case "on":
      return status === "on";
    case "off":
      return status === "off" || status === "notConfigured";
    case "blocked":
      return status === "blocked";
    default: {
      const unknown: never = filter;
      throw new Error(`Unknown filter ${String(unknown)}`);
    }
  }
}

export function FeaturesScreen() {
  const t = useTranslations("settings.featureFlags");
  const { policy, saving, problem, save, dismissProblem } = useFeaturePolicy();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<ReadonlySet<LocationFeatureId>>(
    () => new Set(),
  );
  const [pending, setPending] = useState<PendingDisable | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const view: PolicyView = useMemo(
    () => ({
      features: policy.features,
      unconfigured: new Set(policy.unconfiguredIntegrations),
    }),
    [policy],
  );
  const name = (id: LocationFeatureId) =>
    t(`items.${featureMessageKey(id)}.name`);
  const description = (id: LocationFeatureId) =>
    t(`items.${featureMessageKey(id)}.description`);

  const statuses = locationFeatureSchema.options.map((id) =>
    featureStatus(view, id),
  );
  const count = (wanted: Filter) =>
    statuses.filter((status) => inFilter(wanted, status)).length;
  const textOf = (id: LocationFeatureId) =>
    `${name(id)} ${description(id)}`.toLocaleLowerCase();
  const needle = query.trim().toLocaleLowerCase();
  const narrowing = needle !== "" || filter !== "all";

  const shown = searchEntries(query, textOf)
    .map((entry) => {
      const selfMatches = !needle || textOf(entry.id).includes(needle);
      const children = entry.children
        .map((child) => child.id)
        .filter(
          (id) =>
            (selfMatches || textOf(id).includes(needle)) &&
            inFilter(filter, featureStatus(view, id)),
        );
      const selfShown =
        inFilter(filter, featureStatus(view, entry.id)) && selfMatches;
      return { entry, children, visible: selfShown || children.length > 0 };
    })
    .filter((item) => item.visible);

  const toggleOpen = (id: LocationFeatureId) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allOpen = featureCatalog.every(
    (entry) => entry.children.length === 0 || open.has(entry.id),
  );

  const request = (
    changes: LocationFeatureChange[],
    scope: PendingDisable["scope"],
  ) => {
    const affected = previewLocationFeatureChanges(policy.features, changes);
    if (affected.length === 0) {
      save(changes);
      return;
    }
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setPending({ changes, affected, scope });
  };

  const closePending = (confirmed: boolean) => {
    if (confirmed && pending) save(pending.changes);
    setPending(null);
    requestAnimationFrame(() => returnFocus.current?.focus());
  };

  const blocked = count("blocked");
  const notConfigured = statuses.filter(
    (status) => status === "notConfigured",
  ).length;

  return (
    <div className="@container mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">
            {t("summary", { on: count("on"), total: statuses.length })}
          </span>
          {blocked > 0 ? (
            <span className="text-destructive">
              {" "}
              · {t("summaryBlocked", { count: blocked })}
            </span>
          ) : null}
          {notConfigured > 0 ? (
            <span>
              {" "}
              · {t("summaryNotConfigured", { count: notConfigured })}
            </span>
          ) : null}
        </p>
      </div>

      {problem ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span className="flex-1">
            {problem.kind === "conflict" ? t("conflict") : t("saveFailed")}
          </span>
          {problem.kind === "failed" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => save(problem.changes)}
            >
              {t("retry")}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={dismissProblem}>
              {t("cancel")}
            </Button>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-9 min-w-0 flex-[1_1_16rem] items-center gap-2 rounded-lg bg-background px-3 ring-1 ring-foreground/10 focus-within:ring-3 focus-within:ring-ring/50">
          <SearchIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="sr-only">{t("search")}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search")}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div
          role="group"
          aria-label={t("filterLabel")}
          className="flex flex-wrap gap-0.5 rounded-lg bg-muted p-0.5"
        >
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
              className={cn(
                "h-8 rounded-md px-3 text-[13px] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                filter === item && "bg-background text-foreground shadow-sm",
                item === "blocked" &&
                  filter !== item &&
                  count(item) > 0 &&
                  "text-destructive",
              )}
            >
              {t(
                `filter${item.charAt(0).toUpperCase()}${item.slice(1)}` as "filterAll",
                { count: count(item) },
              )}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          onClick={() =>
            setOpen(
              allOpen
                ? new Set()
                : new Set(
                    featureCatalog
                      .filter((entry) => entry.children.length > 0)
                      .map((entry) => entry.id),
                  ),
            )
          }
        >
          {allOpen ? t("collapseAll") : t("expandAll")}
        </Button>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
          {t("noResults", {
            query:
              query.trim() ||
              t(
                `filter${filter.charAt(0).toUpperCase()}${filter.slice(1)}` as "filterAll",
                { count: 0 },
              ),
          })}
        </p>
      ) : null}

      {featureCategories.map((category) => {
        const items = shown.filter((item) => item.entry.category === category);
        if (items.length === 0) return null;
        return (
          <section
            key={category}
            aria-labelledby={`features-${category}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`features-${category}`} className="text-base font-semibold">
              {t(`categories.${category}`)}
            </h2>
            {items.map(({ entry, children }) => (
              <FeatureCard
                key={entry.id}
                entry={entry}
                childIds={
                  narrowing ? children : entry.children.map((child) => child.id)
                }
                open={open.has(entry.id) || (narrowing && children.length > 0)}
                view={view}
                saving={saving}
                name={name}
                description={description}
                onToggleOpen={() => toggleOpen(entry.id)}
                onRequest={request}
              />
            ))}
          </section>
        );
      })}

      <DisableDialog pending={pending} name={name} onClose={closePending} />
    </div>
  );
}
