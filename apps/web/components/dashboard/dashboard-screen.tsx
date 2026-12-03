"use client";

import { useLocale, useTranslations } from "next-intl";
import { localizedHref } from "@/i18n/links";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  Link2Icon,
  PlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  dashboardOpportunitiesOptions,
  dashboardOpportunityStatusSegments,
  dashboardWindow,
} from "@/lib/dashboard/opportunities";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import {
  BarChart,
  DonutChart,
  HorizontalBars,
  Sparkline,
} from "./dashboard-charts";
import { FunnelCard } from "./funnel-card";

const currency = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function inWindow(value: string | null | undefined, start: Date, end: Date) {
  if (!value) return false;
  const time = Date.parse(value);
  return (
    Number.isFinite(time) && time >= start.getTime() && time < end.getTime()
  );
}

type Bucket = { start: number; end: number; label: string };

function bucketsFor(days: number, locale: string, asOf: number): Bucket[] {
  const { start } = dashboardWindow(days, asOf);
  const count = days <= 7 ? days : days <= 30 ? 4 : 3;
  const boundary = (index: number) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + Math.floor((days * index) / count));
    return date;
  };
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    ...(days <= 7 ? { weekday: "short" } : { month: "short", day: "numeric" }),
  });
  return Array.from({ length: count }, (_, index) => {
    const bucketStart = boundary(index);
    return {
      start: bucketStart.getTime(),
      end: boundary(index + 1).getTime(),
      label: formatter.format(bucketStart),
    };
  });
}

function fillBuckets(
  buckets: Bucket[],
  points: { at: string | null | undefined; amount: number }[],
) {
  const values = buckets.map(() => 0);
  for (const point of points) {
    if (!point.at) continue;
    const time = Date.parse(point.at);
    if (!Number.isFinite(time)) continue;
    const index = buckets.findIndex(
      (bucket) => time >= bucket.start && time < bucket.end,
    );
    if (index >= 0) values[index] += point.amount;
  }
  return values;
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="min-w-0">
      <h2 className="text-base font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function Panel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle className="text-[15px] leading-snug font-medium tracking-[-0.01em] text-balance">
          {title}
        </CardTitle>
        {description ? (
          <CardDescription className="text-xs">{description}</CardDescription>
        ) : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Kpi({
  label,
  value,
  detail,
  values,
  highlight = false,
}: {
  label: string;
  value: string;
  detail: string;
  values?: number[];
  highlight?: boolean;
}) {
  const trend = values?.some((point) => point > 0) ? values : undefined;
  return (
    <Card className={highlight ? "gap-0 py-5 ring-primary/25" : "gap-0 py-5"}>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          {highlight ? (
            <span
              className="size-2 rounded-full bg-brand ring-4 ring-brand/10"
              aria-hidden="true"
            />
          ) : null}
          <span className="text-[13px] font-medium text-muted-foreground">
            {label}
          </span>
        </div>
        <p className="text-[28px] leading-none font-semibold tracking-[-0.04em] tabular-nums">
          {value}
        </p>
        <p className="text-xs text-muted-foreground">{detail}</p>
        {trend ? (
          <div className="mt-1">
            <Sparkline values={trend} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function DashboardScreen({ asOf }: { asOf: number }) {
  const locale = useLocale();
  const t = useTranslations("dashboard.overview");
  const { data: opportunities } = useSuspenseQuery(
    orpc.crm.listDashboardOpportunities.queryOptions(
      dashboardOpportunitiesOptions(orpc.crm.listOpportunities.key(), asOf),
    ),
  );
  const { data: tasks } = useSuspenseQuery(
    orpc.crm.listTasks.queryOptions({ input: { view: "all" } }),
  );
  const { data: workflows } = useSuspenseQuery(
    orpc.workflows.list.queryOptions({
      input: {
        folderId: null,
        view: "all",
        search: "",
        page: 1,
        pageSize: 100,
      },
    }),
  );
  const [range, setRange] = useState("30");
  const rangeLabels = {
    "7": t("range7"),
    "30": t("range30"),
    "90": t("range90"),
  };
  const days = range === "7" || range === "90" ? Number(range) : 30;
  const period = useMemo(() => dashboardWindow(days, asOf), [days, asOf]);
  const buckets = useMemo(
    () => bucketsFor(days, locale, asOf),
    [days, locale, asOf],
  );

  const items = useMemo(
    () =>
      opportunities.filter((item) =>
        inWindow(item.createdAt, period.start, period.end),
      ),
    [opportunities, period],
  );
  const won = items.filter((item) => item.status === "won");
  const wonValue = won.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const totalValue = items.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const conversion = items.length
    ? Math.round((won.length / items.length) * 100)
    : 0;
  const pendingTasks = useMemo(
    () => tasks.tasks.filter((task) => task.status !== "done"),
    [tasks.tasks],
  );
  const publishedWorkflows = workflows.items.filter(
    (workflow) => workflow.status === "published",
  ).length;

  const addedValue = useMemo(
    () =>
      fillBuckets(
        buckets,
        items.map((item) => ({ at: item.createdAt, amount: item.amount ?? 0 })),
      ),
    [buckets, items],
  );
  const wonByPeriod = useMemo(
    () =>
      fillBuckets(
        buckets,
        items
          .filter((item) => item.status === "won")
          .map((item) => ({ at: item.createdAt, amount: 1 })),
      ),
    [buckets, items],
  );
  const taskDue = useMemo(
    () =>
      fillBuckets(
        buckets,
        pendingTasks.map((task) => ({ at: task.dueAt, amount: 1 })),
      ),
    [buckets, pendingTasks],
  );
  const bucketLabels = buckets.map((bucket) => bucket.label);
  const empty = t("empty");

  const statusSegments = useMemo(
    () => dashboardOpportunityStatusSegments(items, t),
    [items, t],
  );
  const sourceRows = useMemo(() => {
    const counts = new Map<string | null, number>();
    for (const item of items) {
      const source = item.source?.trim() || null;
      counts.set(source, (counts.get(source) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([source, value]) => ({
        id: source === null ? "unattributed" : `source:${source}`,
        label: source ?? t("unattributed"),
        value,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [items, t]);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
            {t("title")}
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            {t("description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            items={rangeLabels}
            value={range}
            onValueChange={(value) => setRange(value ?? "30")}
          >
            <SelectTrigger aria-label={t("rangeLabel")} className="h-8 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(rangeLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            render={
              <Link href={localizedHref(routes.workflowsOverview, locale)} />
            }
            nativeButton={false}
          >
            {t("workflowOverview")} <ChevronRightIcon className="size-3.5" />
          </Button>
          <Button
            size="sm"
            render={
              <Link href={localizedHref(routes.crmOpportunities, locale)} />
            }
            nativeButton={false}
          >
            <PlusIcon className="size-3.5" /> {t("newOpportunity")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label={t("opportunityValue")}
          value={currency.format(totalValue)}
          detail={t("opportunityDetail", { count: items.length })}
          values={addedValue}
        />
        <Kpi
          label={t("dealsWon")}
          value={String(won.length)}
          detail={t("dealsWonDetail", { amount: currency.format(wonValue) })}
          values={wonByPeriod}
        />
        <Kpi
          label={t("attention")}
          value={String(pendingTasks.length)}
          detail={t("attentionDetail")}
          highlight
        />
        <Kpi
          label={t("workflowsLive")}
          value={String(publishedWorkflows)}
          detail={t("workflowsDetail", { total: workflows.total })}
        />
      </div>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title={t("pipelineTitle")}
          description={t("pipelineDescription")}
        />
        <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.8fr)]">
          <FunnelCard />
          <Panel title={t("statusTitle")} description={t("statusDescription")}>
            {items.length > 0 ? (
              <DonutChart
                segments={statusSegments}
                label={t("statusTitle")}
                totalLabel={t("total")}
                emptyLabel={empty}
                sizeClassName="size-48 sm:size-52"
                centerValueClassName="text-3xl"
                stackedLegend
              />
            ) : (
              <p className="py-4 text-sm text-muted-foreground">{empty}</p>
            )}
          </Panel>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title={t("performanceTitle")}
          description={t("performanceDescription")}
        />
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel title={t("valueTitle")} description={t("valueDescription")}>
            <BarChart
              values={addedValue}
              labels={bucketLabels}
              emptyLabel={empty}
              format={(value) => currency.format(value)}
            />
          </Panel>
          <Panel
            title={t("conversionTitle")}
            description={t("conversionDescription")}
          >
            <div className="space-y-4">
              <div className="flex items-end gap-4">
                <div className="flex items-baseline gap-1.5">
                  <p className="text-5xl leading-none font-semibold tracking-[-0.06em] tabular-nums">
                    {conversion}
                  </p>
                  <span className="text-lg font-medium text-muted-foreground">
                    %
                  </span>
                </div>
              </div>
              <div
                className="h-2.5 overflow-hidden rounded-full bg-muted/80"
                role="img"
                aria-label={`${t("conversionTitle")}: ${conversion}%`}
              >
                <div
                  className="h-full min-w-0 rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
                  style={{ width: `${conversion}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {t("dealsWon")}
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {t("wonAmount", { amount: currency.format(wonValue) })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">
                    {t("fromCount", { count: items.length })}
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {t("wonCount", { count: won.length })}
                  </p>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title={t("breakdownTitle")}
          description={t("breakdownDescription")}
        />
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel
            title={t("deadlinesTitle")}
            description={t("deadlinesDescription")}
          >
            <BarChart
              values={taskDue}
              labels={bucketLabels}
              emptyLabel={empty}
              heightClassName="h-52"
              format={(value) => t("taskCount", { count: value })}
            />
          </Panel>
          <Panel
            title={t("sourcesTitle")}
            description={t("sourcesDescription")}
          >
            <HorizontalBars
              rows={sourceRows}
              emptyLabel={empty}
              format={(value) => String(value)}
            />
          </Panel>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 text-sm ring-1 ring-foreground/10">
        <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <Link2Icon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t("footer")}</span>
        </div>
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 text-foreground underline"
          render={<Link href={localizedHref(routes.channels, locale)} />}
          nativeButton={false}
        >
          {t("connections")} <ArrowUpRightIcon className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
