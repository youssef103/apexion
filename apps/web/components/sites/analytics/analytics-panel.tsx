"use client";

import {
  keepPreviousData,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@systemcraft/design-system/components";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  SITE_AREAS,
  isPublishableSiteKind,
  type SiteKind,
  isLocationFeatureEnabled,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  funnelStepRows,
  isEmptyAnalytics,
  percent,
} from "../sites-analytics-logic";
import {
  EmptyState,
  SectionCard,
  StatTile,
  sitesPressClass,
} from "../sites-ui";
import { AnalyticsChart } from "./analytics-chart";
import { BreakdownPanel } from "./breakdown-panel";
import { FunnelSteps } from "./funnel-steps";

type Days = "7" | "14" | "30" | "90";
const PRESETS: Days[] = ["7", "14", "30", "90"];
const ALL_ITEMS = "all";

/**
 * Views, conversions and breakdowns for one area (or one item in it).
 * `kind` pins the area (capture tabs); without it the user picks one.
 */
export function AnalyticsPanel({ kind }: { kind?: SiteKind }) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const enabled = SITE_AREAS.filter(
    (area) =>
      isLocationFeatureEnabled(features, area.flag) &&
      isPublishableSiteKind(area.kind),
  );
  const [selection, setSelection] = useState<SiteKind | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [days, setDays] = useState<Days>("14");
  const entity =
    kind ??
    enabled.find((area) => area.kind === selection)?.kind ??
    enabled[0]?.kind;

  const items = useQuery({
    ...orpc.sites.list.queryOptions({
      input: {
        kind: entity ?? "funnels",
        folderId: null,
        view: "list",
        search: "",
        sort: "name",
        direction: "asc",
        page: 1,
        pageSize: 100,
      },
    }),
    enabled: entity !== undefined,
  });
  const itemIdValid = items.data?.items.some((item) => item.id === itemId);
  const activeItemId = itemIdValid ? itemId : null;

  const analytics = useQuery({
    ...orpc.sites.analytics.queryOptions({
      input: { entity: entity ?? "funnels", itemId: activeItemId, days },
    }),
    enabled: features.analytics && entity !== undefined,
    placeholderData: keepPreviousData,
  });
  const data = analytics.data;

  const funnel = useQuery({
    ...orpc.sites.get.queryOptions({ input: { id: activeItemId ?? "" } }),
    enabled: entity === "funnels" && activeItemId !== null,
  });
  const funnelRows = useMemo(() => {
    const document = funnel.data?.document;
    if (!data || !document || document.kind !== "funnels") return null;
    return funnelStepRows(document.steps, data.topPaths);
  }, [funnel.data, data]);

  if (entity === undefined) {
    return <EmptyState title={t("analytics.noData")} />;
  }

  const number = new Intl.NumberFormat(locale);
  const conversion = data
    ? new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(percent(data.optIns, data.pageViews))
    : "—";

  return (
    <SectionCard
      title={t("common.analytics")}
      description={t("analytics.description")}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {!kind ? (
          <Select
            value={entity}
            onValueChange={(value) => {
              setSelection(value as SiteKind);
              setItemId(null);
            }}
          >
            <SelectTrigger
              className="h-9 w-40 text-sm"
              aria-label={t("analytics.entity")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {enabled.map((area) => (
                <SelectItem key={area.kind} value={area.kind}>
                  {t(`areas.${area.kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Select
          value={activeItemId ?? ALL_ITEMS}
          onValueChange={(value) =>
            setItemId(value === ALL_ITEMS ? null : value)
          }
        >
          <SelectTrigger
            className="h-9 w-48 text-sm"
            aria-label={t("analytics.item")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_ITEMS}>{t("analytics.allItems")}</SelectItem>
            {(items.data?.items ?? []).map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div
          className="flex gap-0.5 rounded-lg bg-muted/60 p-1 sm:ms-auto"
          role="group"
          aria-label={t("analytics.dateRange")}
        >
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={days === preset}
              aria-label={t(`analytics.last${preset}Days`)}
              title={t(`analytics.last${preset}Days`)}
              onClick={() => setDays(preset)}
              className={cn(
                sitesPressClass,
                "rounded-md px-2.5 py-1 text-xs font-medium tabular-nums",
                days === preset
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t("analytics.presetDays", { count: Number(preset) })}
            </button>
          ))}
        </div>
      </div>

      {analytics.error && !data ? (
        <div
          className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          <span className="me-auto">
            {t("analytics.loadFailed")} {analytics.error.message}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void analytics.refetch()}
          >
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : analytics.isPending || !data ? (
        <div
          className="space-y-4"
          role="status"
          aria-label={t("analytics.loading")}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
          <Skeleton className="h-44 w-full" />
        </div>
      ) : (
        <div
          aria-busy={analytics.isFetching}
          className={cn(
            "transition-opacity duration-150 motion-reduce:transition-none",
            analytics.isPlaceholderData && "opacity-60",
          )}
        >
          {analytics.error ? (
            <p className="mb-3 text-sm text-destructive" role="alert">
              {t("analytics.loadFailed")} {analytics.error.message}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label={t("analytics.pageViews")}
              value={number.format(data.pageViews)}
            />
            <StatTile
              label={t("analytics.optIns")}
              value={number.format(data.optIns)}
            />
            <StatTile
              label={t("analytics.sales")}
              value={number.format(data.sales)}
            />
            <StatTile
              label={t("analytics.optInConversion")}
              value={conversion}
            />
          </div>

          {isEmptyAnalytics(data) ? (
            <EmptyState
              title={t("analytics.emptyTitle")}
              description={t("analytics.emptyDescription")}
            />
          ) : (
            <>
              <div className="mt-5">
                <AnalyticsChart
                  series={data.series}
                  days={Number(days)}
                  now={analytics.dataUpdatedAt}
                />
              </div>
              {entity === "funnels" && activeItemId === null ? (
                <p className="mt-4 text-xs text-muted-foreground">
                  {t("analytics.funnelPick")}
                </p>
              ) : null}
              {funnelRows && funnelRows.length > 0 ? (
                <div className="mt-5">
                  <FunnelSteps rows={funnelRows} />
                </div>
              ) : null}
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <BreakdownPanel
                  title={t("analytics.browsers")}
                  rows={data.browsers}
                />
                <BreakdownPanel
                  title={t("analytics.devices")}
                  rows={data.devices}
                />
                <BreakdownPanel
                  title={t("analytics.countries")}
                  rows={data.countries}
                />
                <BreakdownPanel
                  title={t("analytics.topPages")}
                  rows={data.topPaths.map((item) => ({
                    label: item.path,
                    count: item.views,
                  }))}
                />
              </div>
            </>
          )}
        </div>
      )}
    </SectionCard>
  );
}
