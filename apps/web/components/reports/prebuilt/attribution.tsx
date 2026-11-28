"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { RotateCwIcon } from "lucide-react";
import { toast } from "sonner";
import { AreaChart } from "@/components/dashboard/dashboard-charts";
import {
  ATTRIBUTION_KPIS,
  attributionSeries,
  daysBetween,
  formatCurrency,
  formatNumber,
  isoDateDaysAgo,
  type AttributionGranularity,
  type AttributionMetric,
  type AttributionModel,
} from "./sample-data";
import {
  DateRangePicker,
  ReportCard,
  SampleDataNotice,
  type DateRange,
} from "./table-parts";

const getMetrics = (
  t: (key: string) => string,
): readonly { id: AttributionMetric; label: string }[] => [
  { id: "revenue", label: t("ads.revenue") },
  { id: "leads", label: t("ads.leads") },
  { id: "opportunities", label: t("agent.opportunities") },
];

const GRANULARITIES: readonly AttributionGranularity[] = [
  "day",
  "week",
  "month",
];

const getGranularityLabel = (
  t: (key: string) => string,
): Record<AttributionGranularity, string> => ({
  day: t("common.day"),
  week: t("common.week"),
  month: t("common.month"),
});

const getMetricHeading = (
  t: (key: string) => string,
): Record<AttributionMetric, string> => ({
  revenue: t("attribution.revenueGenerated"),
  leads: t("attribution.leadsGenerated"),
  opportunities: t("attribution.opportunitiesGenerated"),
});

function isMetric(value: string | null): value is AttributionMetric {
  return value === "revenue" || value === "leads" || value === "opportunities";
}

function isGranularity(value: string | null): value is AttributionGranularity {
  return GRANULARITIES.some((entry) => entry === value);
}

export function AttributionReport() {
  const t = useTranslations("reports");
  const METRICS = getMetrics(t);
  const GRANULARITY_LABEL = getGranularityLabel(t);
  const METRIC_HEADING = getMetricHeading(t);
  const [range, setRange] = useState<DateRange>({
    from: isoDateDaysAgo(29),
    to: isoDateDaysAgo(0),
  });
  const [model, setModel] = useState<AttributionModel>("first");
  const [metric, setMetric] = useState<AttributionMetric>("revenue");
  const [granularity, setGranularity] = useState<AttributionGranularity>("day");
  const [revision, setRevision] = useState(0);

  const selectedDays = Math.max(
    1,
    Math.min(30, daysBetween(range.from, range.to) + 1),
  );
  const series = useMemo(
    () => attributionSeries(model, metric, granularity, revision),
    [model, metric, granularity, revision],
  );
  const pointCount =
    granularity === "day"
      ? Math.min(series.values.length, selectedDays)
      : granularity === "week"
        ? Math.min(
            series.values.length,
            Math.max(1, Math.ceil(selectedDays / 7)),
          )
        : Math.min(
            series.values.length,
            Math.max(1, Math.ceil(selectedDays / 30)),
          );
  const values = series.values.slice(-pointCount);
  const labels = series.labels.slice(-pointCount);
  const format = metric === "revenue" ? formatCurrency : formatNumber;
  const kpis = ATTRIBUTION_KPIS[model];
  const kpiCards = [
    {
      metric: "revenue" as const,
      title: t("attribution.revenueClosed"),
      value: formatCurrency(kpis.revenueClosed),
    },
    {
      metric: "leads" as const,
      title: t("agent.totalLeads"),
      value: formatNumber(kpis.totalLeads),
    },
    {
      metric: "opportunities" as const,
      title: t("attribution.opportunitiesWon"),
      value: formatNumber(kpis.opportunitiesWon),
    },
  ];
  const orderedKpiCards = [
    ...kpiCards.filter((card) => card.metric === metric),
    ...kpiCards.filter((card) => card.metric !== metric),
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
            {t("attribution.heading")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("attribution.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t("attribution.modelAria")}
            className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={model === "first" ? "default" : "ghost"}
              aria-pressed={model === "first"}
              onClick={() => setModel("first")}
            >
              {t("attribution.first")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={model === "last" ? "default" : "ghost"}
              aria-pressed={model === "last"}
              onClick={() => setModel("last")}
            >
              {t("attribution.last")}
            </Button>
          </div>
          <DateRangePicker value={range} onChange={setRange} />
          <Button
            variant="outline"
            aria-label={t("attribution.refreshSample")}
            onClick={() => {
              setRevision((current) => current + 1);
              toast.success(t("attribution.sampleRefreshed"));
            }}
          >
            <RotateCwIcon className="size-3.5" /> {t("attribution.refresh")}
          </Button>
        </div>
      </div>

      <SampleDataNotice
        provider="Attribution"
        description={t("attribution.sampleDescription")}
      />

      <Tabs
        value={metric}
        onValueChange={(value) => {
          if (isMetric(value)) setMetric(value);
        }}
      >
        <TabsList variant="line">
          {METRICS.map((entry) => (
            <TabsTrigger key={entry.id} value={entry.id}>
              {entry.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="grid gap-3 sm:grid-cols-3">
        {orderedKpiCards.map((card, index) => (
          <ReportCard
            key={card.metric}
            title={card.title}
            className={
              index === 0 ? "border-primary ring-1 ring-primary/20" : undefined
            }
          >
            <p className="text-2xl font-semibold tracking-[-0.03em] tabular-nums">
              {card.value}
            </p>
          </ReportCard>
        ))}
      </div>

      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <div>
            <h2 className="text-sm font-medium">{METRIC_HEADING[metric]}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {METRICS.find((entry) => entry.id === metric)?.label} by{" "}
              {model === "first"
                ? t("attribution.firstLower")
                : t("attribution.lastLower")}{" "}
              attribution
            </p>
          </div>
          <Select
            value={granularity}
            items={GRANULARITIES.map((entry) => ({
              value: entry,
              label: GRANULARITY_LABEL[entry],
            }))}
            onValueChange={(value) => {
              if (isGranularity(value)) setGranularity(value);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={t("attribution.chartGranularity")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">{t("common.day")}</SelectItem>
              <SelectItem value="week">{t("common.week")}</SelectItem>
              <SelectItem value="month">{t("common.month")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <CardContent className="pt-3">
          <AreaChart
            values={values.length > 0 ? values : [0]}
            labels={labels.length > 0 ? labels : ["—"]}
            format={format}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default AttributionReport;
