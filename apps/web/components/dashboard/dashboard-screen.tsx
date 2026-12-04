"use client";

import { useLocale, useTranslations } from "next-intl";
import { localizedHref } from "@/i18n/links";

import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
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
import { useMemo, useState, type CSSProperties } from "react";
import {
  dashboardOpportunitiesOptions,
  dashboardOpportunityStatusSegments,
  dashboardWindow,
} from "@/lib/dashboard/opportunities";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import {
  BarChart,
  DonutChart,
  HorizontalBars,
  Sparkline,
} from "./dashboard-charts";
import { FunnelCard } from "./funnel-card";
import {
  dashboardRangeSchema,
  type DashboardLayout,
  type DashboardReport,
} from "@systemcraft/shared";

const currency = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

type DashboardWidget = "summary" | "pipeline" | "performance" | "breakdown";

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

function ConnectorCard({
  title,
  description,
  connectLabel,
  href,
  metric,
  manageLabel,
  failedLabel,
}: {
  title: string;
  description: string;
  connectLabel: string;
  href: string;
  metric?: { label: string; detail: string } | null;
  manageLabel: string;
  failedLabel?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[15px] leading-snug font-medium">
          {title}
        </CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
          <div>
            <p className="font-medium text-foreground">
              {metric?.label ?? failedLabel ?? connectLabel}
            </p>
            {metric ? <p className="text-xs">{metric.detail}</p> : null}
          </div>
          <Link
            href={href}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {metric || failedLabel ? manageLabel : connectLabel}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardScreen({ asOf }: { asOf: number }) {
  const locale = useLocale();
  const t = useTranslations("dashboard.overview");
  const queryClient = useQueryClient();
  const { data: viewer } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const [range, setRange] = useState<DashboardReport["range"]>("30");
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const { data: emailStats, isError: emailFailed } = useQuery({
    ...orpc.marketing.emails.statistics.queryOptions({
      input: { range: `${range}d` },
    }),
    enabled: features.marketingEmails,
  });
  const { data: adStats, isError: adsFailed } = useQuery({
    ...orpc.dashboard.getAdMetrics.queryOptions({
      input: { range },
    }),
    enabled: features.adManager,
  });
  const formatCount = new Intl.NumberFormat(locale);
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
  const { data: savedLayout } = useSuspenseQuery(
    orpc.dashboard.getLayout.queryOptions(),
  );
  const layout = savedLayout;
  const updateLayout = useMutation({
    mutationFn: (input: Parameters<typeof client.dashboard.updateLayout>[0]) =>
      client.dashboard.updateLayout(input),
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.dashboard.getLayout.queryKey(), saved);
      setEditing(false);
    },
  });
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(layout.note);
  const [shareCopied, setShareCopied] = useState(false);
  const [draggedWidget, setDraggedWidget] = useState<DashboardWidget | null>(
    null,
  );
  const [visibleWidgets, setVisibleWidgets] = useState<Set<DashboardWidget>>(
    () =>
      new Set(
        layout.widgets
          .filter((widget) => widget.visible)
          .map((widget) => widget.id),
      ),
  );
  const [widgetOrder, setWidgetOrder] = useState<DashboardWidget[]>(() =>
    [...layout.widgets]
      .sort((a, b) => a.order - b.order)
      .map((widget) => widget.id),
  );
  const [widgetSpans, setWidgetSpans] = useState<
    Record<DashboardWidget, 1 | 2 | 4>
  >(
    () =>
      Object.fromEntries(
        layout.widgets.map((widget) => [widget.id, widget.span]),
      ) as Record<DashboardWidget, 1 | 2 | 4>,
  );
  function moveWidget(widget: DashboardWidget, direction: -1 | 1) {
    const index = widgetOrder.indexOf(widget);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= widgetOrder.length) return;
    const next = [...widgetOrder];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setWidgetOrder(next);
  }
  function dropWidget(target: DashboardWidget) {
    if (!draggedWidget || draggedWidget === target) return;
    const next = [...widgetOrder];
    const from = next.indexOf(draggedWidget);
    const to = next.indexOf(target);
    if (from < 0 || to < 0) return;
    next.splice(from, 1);
    next.splice(to, 0, draggedWidget);
    setWidgetOrder(next);
    setDraggedWidget(null);
  }
  function setWidgetSpan(widget: DashboardWidget, span: 1 | 2 | 4) {
    const next = { ...widgetSpans, [widget]: span };
    setWidgetSpans(next);
  }
  const widgetStyle = (widget: DashboardWidget) =>
    ({
      order: widgetOrder.indexOf(widget),
      "--widget-span": `span ${widgetSpans[widget] ?? 1}`,
    }) as CSSProperties;
  function toggleWidget(widget: DashboardWidget) {
    setVisibleWidgets((current) => {
      const next = new Set(current);
      if (next.has(widget)) next.delete(widget);
      else next.add(widget);
      return next;
    });
  }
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
  const reportLayout: DashboardLayout = {
    note,
    widgets: widgetOrder.map((id, order) => ({
      id,
      order,
      visible: visibleWidgets.has(id),
      span: widgetSpans[id] ?? 1,
    })),
  };
  const exportReport = useMutation({
    mutationFn: async (action: "preview" | "pdf" | "share") => {
      const report: DashboardReport = {
        asOf: new Date(asOf).toISOString(),
        range,
        layout: reportLayout,
        sections: [
          {
            id: "summary",
            title: t("widget.summary"),
            rows: [
              [t("opportunityValue"), currency.format(totalValue)],
              [t("dealsWon"), String(won.length)],
              [t("attention"), String(pendingTasks.length)],
              [t("workflowsLive"), String(publishedWorkflows)],
            ],
          },
          {
            id: "pipeline",
            title: t("pipelineTitle"),
            rows: statusSegments.map((segment) => [
              segment.label,
              String(segment.value),
            ]),
          },
          {
            id: "performance",
            title: t("performanceTitle"),
            rows: [
              [t("conversionTitle"), `${conversion}%`],
              [t("dealsWon"), currency.format(wonValue)],
              ...bucketLabels.map((label, index): [string, string] => [
                label,
                currency.format(addedValue[index] ?? 0),
              ]),
            ],
          },
          {
            id: "breakdown",
            title: t("breakdownTitle"),
            rows: [
              ...sourceRows.map((row): [string, string] => [
                row.label.slice(0, 220),
                String(row.value),
              ]),
              ...bucketLabels.map((label, index): [string, string] => [
                `${t("deadlinesTitle")} · ${label}`,
                String(taskDue[index] ?? 0),
              ]),
            ],
          },
        ],
      };
      const { token } = await client.dashboard.createReport(report);
      const url = new URL(
        `${localizedHref(routes.dashboard, locale)}/${action === "pdf" ? "report.pdf" : "report"}`,
        window.location.origin,
      );
      url.searchParams.set("snapshot", token);
      if (action === "share") {
        await navigator.clipboard.writeText(url.toString());
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      } else {
        window.location.assign(url);
      }
    },
  });

  return (
    <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-10 px-4 py-6 lg:px-6 lg:py-8 xl:grid-cols-4">
      <div className="col-span-full flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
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
            onValueChange={(value) =>
              setRange(dashboardRangeSchema.safeParse(value).data ?? "30")
            }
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
          {viewer.capabilities.includes("settings.manage") ? (
            <Button
              variant="outline"
              size="sm"
              type="button"
              disabled={updateLayout.isPending}
              onClick={() =>
                editing ? updateLayout.mutate(reportLayout) : setEditing(true)
              }
            >
              {editing ? t("doneEditing") : t("editDashboard")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={exportReport.isPending}
            onClick={() => exportReport.mutate("preview")}
          >
            {t("previewReport")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={exportReport.isPending}
            onClick={() => exportReport.mutate("pdf")}
          >
            {t("downloadPdf")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={exportReport.isPending}
            onClick={() => exportReport.mutate("share")}
          >
            {shareCopied ? t("linkCopied") : t("shareDashboard")}
          </Button>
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

      {updateLayout.isError || exportReport.isError ? (
        <p role="alert" className="col-span-full text-sm text-destructive">
          {t(updateLayout.isError ? "layoutSaveFailed" : "reportFailed")}
        </p>
      ) : null}
      {editing ? (
        <fieldset
          disabled={updateLayout.isPending}
          className="col-span-full flex flex-wrap gap-2 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/10"
        >
          {widgetOrder.map((widget, index) => (
            <label
              key={widget}
              draggable
              onDragStart={() => setDraggedWidget(widget)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropWidget(widget)}
              className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={visibleWidgets.has(widget)}
                onChange={() => toggleWidget(widget)}
              />
              {t(`widget.${widget}`)}
              <button
                type="button"
                onClick={() => moveWidget(widget, -1)}
                disabled={index === 0}
                aria-label={t("moveUp")}
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => moveWidget(widget, 1)}
                disabled={index === widgetOrder.length - 1}
                aria-label={t("moveDown")}
              >
                ↓
              </button>
              <select
                value={widgetSpans[widget] ?? 1}
                onChange={(event) =>
                  setWidgetSpan(widget, Number(event.target.value) as 1 | 2 | 4)
                }
                aria-label={t("widgetSpan")}
              >
                <option value="1">1×</option>
                <option value="2">2×</option>
                <option value="4">4×</option>
              </select>
            </label>
          ))}
        </fieldset>
      ) : null}

      {editing || note ? (
        <div className="col-span-full rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/10">
          <label className="flex flex-col gap-2 text-sm font-medium">
            {t("stickyNote")}
            <textarea
              className="min-h-16 rounded-lg border bg-background px-3 py-2 text-sm font-normal"
              value={note}
              readOnly={!editing || updateLayout.isPending}
              maxLength={2000}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("stickyNotePlaceholder")}
            />
          </label>
        </div>
      ) : null}

      {visibleWidgets.has("summary") ? (
        <div
          style={widgetStyle("summary")}
          className="@container min-w-0 xl:[grid-column:var(--widget-span)]"
        >
          <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">
            <Kpi
              label={t("opportunityValue")}
              value={currency.format(totalValue)}
              detail={t("opportunityDetail", { count: items.length })}
              values={addedValue}
            />
            <Kpi
              label={t("dealsWon")}
              value={String(won.length)}
              detail={t("dealsWonDetail", {
                amount: currency.format(wonValue),
              })}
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
        </div>
      ) : null}

      {visibleWidgets.has("pipeline") ? (
        <section
          style={widgetStyle("pipeline")}
          className="@container flex min-w-0 flex-col gap-4 xl:[grid-column:var(--widget-span)]"
        >
          <SectionHeading
            title={t("pipelineTitle")}
            description={t("pipelineDescription")}
          />
          <div className="grid items-stretch gap-4 @3xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.8fr)]">
            <FunnelCard />
            <Panel
              title={t("statusTitle")}
              description={t("statusDescription")}
            >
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
      ) : null}

      {visibleWidgets.has("performance") ? (
        <section
          style={widgetStyle("performance")}
          className="@container flex min-w-0 flex-col gap-4 xl:[grid-column:var(--widget-span)]"
        >
          <SectionHeading
            title={t("performanceTitle")}
            description={t("performanceDescription")}
          />
          <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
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
      ) : null}

      {visibleWidgets.has("breakdown") ? (
        <section
          style={widgetStyle("breakdown")}
          className="@container flex min-w-0 flex-col gap-4 xl:[grid-column:var(--widget-span)]"
        >
          <SectionHeading
            title={t("breakdownTitle")}
            description={t("breakdownDescription")}
          />
          <div className="grid gap-4 @3xl:grid-cols-2">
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
      ) : null}

      <section className="order-5 col-span-full flex flex-col gap-4">
        <SectionHeading
          title={t("connectionsTitle")}
          description={t("connectionsDescription")}
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(
            [
              ["adsTitle", "adsDescription"],
              ["googleBusinessTitle", "googleBusinessDescription"],
              ["emailTitle", "emailDescription"],
              ["analyticsTitle", "analyticsDescription"],
            ] as const
          ).map(([titleKey, descriptionKey]) => (
            <ConnectorCard
              key={titleKey}
              title={t(`connector.${titleKey}`)}
              description={t(`connector.${descriptionKey}`)}
              connectLabel={t("connector.connect")}
              manageLabel={t("connector.manage")}
              failedLabel={
                (titleKey === "emailTitle" && emailFailed) ||
                (titleKey === "adsTitle" &&
                  (adsFailed || adStats?.status === "error"))
                  ? t("connector.error")
                  : undefined
              }
              href={localizedHref(routes.channels, locale)}
              metric={
                titleKey === "emailTitle" &&
                emailStats &&
                emailStats.campaignsWithStats > 0
                  ? {
                      label: t("connector.delivered", {
                        count: formatCount.format(emailStats.delivered),
                      }),
                      detail: t("connector.emailRates", {
                        opens: formatCount.format(emailStats.openRate),
                        clicks: formatCount.format(emailStats.clickRate),
                      }),
                    }
                  : titleKey === "adsTitle" && adStats?.status === "connected"
                    ? {
                        label: t("connector.impressions", {
                          count: formatCount.format(adStats.impressions),
                        }),
                        detail: t("connector.clicks", {
                          count: formatCount.format(adStats.clicks),
                        }),
                      }
                    : undefined
              }
            />
          ))}
        </div>
      </section>

      <div className="order-6 col-span-full flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 text-sm ring-1 ring-foreground/10">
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
