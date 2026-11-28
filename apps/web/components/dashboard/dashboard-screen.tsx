"use client";

import { useLocale } from "next-intl";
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
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import {
  AreaChart,
  BarChart,
  DonutChart,
  HorizontalBars,
  RadialGauge,
  Sparkline,
  type ChartSegment,
} from "./dashboard-charts";
import { FunnelCard } from "./funnel-card";

const currency = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const month = new Intl.DateTimeFormat(undefined, { month: "short" });
const monthLabels = Array.from({ length: 6 }, (_, index) =>
  month.format(new Date(2025, index, 1)),
);
const palette = [
  "var(--primary)",
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
];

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
  values: number[];
  highlight?: boolean;
}) {
  return (
    <Card className={`gap-0 py-5${highlight ? "ring-primary/25" : ""}`}>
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
        <div className="mt-1">
          <Sparkline values={values} />
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardScreen() {
  const locale = useLocale();
  const { data: opportunities } = useSuspenseQuery(
    orpc.crm.listOpportunities.queryOptions({
      input: { filters: { groups: [] }, page: 1, pageSize: 100 },
    }),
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

  const items = opportunities.opportunities;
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

  const monthly = useMemo(() => {
    const buckets = Array(6).fill(0) as number[];
    for (const item of items) {
      if (!item.expectedCloseDate) continue;
      const index = new Date(item.expectedCloseDate).getMonth();
      if (index >= 0 && index < 6) buckets[index] += item.amount ?? 0;
    }
    return buckets;
  }, [items]);
  const cumulative = useMemo(
    () =>
      monthly.map((_, index) =>
        monthly.slice(0, index + 1).reduce((sum, value) => sum + value, 0),
      ),
    [monthly],
  );
  const wonByMonth = useMemo(() => {
    const buckets = Array(6).fill(0) as number[];
    for (const item of items) {
      if (item.status !== "won" || !item.expectedCloseDate) continue;
      const index = new Date(item.expectedCloseDate).getMonth();
      if (index >= 0 && index < 6) buckets[index] += 1;
    }
    return buckets;
  }, [items]);
  const taskDue = useMemo(() => {
    const buckets = Array(6).fill(0) as number[];
    for (const task of pendingTasks) {
      if (!task.dueAt) continue;
      const index = new Date(task.dueAt).getMonth();
      if (index >= 0 && index < 6) buckets[index] += 1;
    }
    return buckets;
  }, [pendingTasks]);
  const workflowPulse = useMemo(() => {
    const flags = workflows.items
      .slice(0, 8)
      .map((workflow) => (workflow.status === "published" ? 1 : 0));
    const series = flags.map((_, index) =>
      flags.slice(0, index + 1).reduce<number>((sum, value) => sum + value, 0),
    );
    return series.length > 0 ? series : [0];
  }, [workflows.items]);

  const statusSegments = useMemo<ChartSegment[]>(
    () => [
      {
        label: "Open",
        value: items.filter((item) => item.status === "open").length,
        color: "var(--primary)",
      },
      {
        label: "Won",
        value: items.filter((item) => item.status === "won").length,
        color: "var(--series-1)",
      },
      {
        label: "Abandoned",
        value: items.filter((item) => item.status === "abandon").length,
        color: "var(--muted-foreground)",
      },
    ],
    [items],
  );
  const stageSegments = useMemo<ChartSegment[]>(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.stageName, (counts.get(item.stageName) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, value], index) => ({
        label,
        value,
        color: palette[index % palette.length]!,
      }));
  }, [items]);
  const stageAmounts = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const item of items) {
      amounts.set(
        item.stageName,
        (amounts.get(item.stageName) ?? 0) + (item.amount ?? 0),
      );
    }
    return [...amounts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [items]);
  const sourceRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const source = item.source?.trim() || "Unattributed";
      counts.set(source, (counts.get(source) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [items]);
  const taskSegments = useMemo<ChartSegment[]>(
    () => [
      {
        label: "Pending",
        value: tasks.tasks.filter((task) => task.status !== "done").length,
        color: "var(--primary)",
      },
      {
        label: "Done",
        value: tasks.tasks.filter((task) => task.status === "done").length,
        color: "var(--series-1)",
      },
    ],
    [tasks.tasks],
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            A snapshot of your workspace activity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={range}
            onValueChange={(value) => setRange(value ?? "30")}
          >
            <SelectTrigger
              aria-label="Dashboard date range"
              className="h-8 w-36"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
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
            Workflow overview <ChevronRightIcon className="size-3.5" />
          </Button>
          <Button
            size="sm"
            render={<Link href={routes.crmOpportunities} />}
            nativeButton={false}
          >
            <PlusIcon className="size-3.5" /> New opportunity
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Opportunity value"
          value={currency.format(totalValue)}
          detail={`Across ${items.length} opportunities`}
          values={monthly}
        />
        <Kpi
          label="Deals won"
          value={String(won.length)}
          detail={`${currency.format(wonValue)} closed`}
          values={wonByMonth}
        />
        <Kpi
          label="Needs your attention"
          value={String(pendingTasks.length)}
          detail="Tasks still open"
          values={taskDue}
          highlight
        />
        <Kpi
          label="Workflows live"
          value={String(publishedWorkflows)}
          detail={`Of ${workflows.total} workflows`}
          values={workflowPulse}
        />
      </div>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Pipeline"
          description="Where opportunities stand and how they move."
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <FunnelCard />
          <Panel title="Opportunity status" description="By current status">
            <DonutChart segments={statusSegments} label="Opportunity status" />
          </Panel>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Performance"
          description="Value and conversion across your opportunities."
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel
            title="Opportunity value"
            description="Expected close value by month"
          >
            <BarChart
              values={monthly}
              labels={monthLabels}
              format={(value) => currency.format(value)}
            />
          </Panel>
          <Panel title="Cumulative value" description="Running total by month">
            <AreaChart
              values={cumulative}
              labels={monthLabels}
              format={(value) => currency.format(value)}
            />
          </Panel>
          <Panel
            title="Stage distribution"
            description="Opportunities per stage"
          >
            <DonutChart segments={stageSegments} label="Stage distribution" />
          </Panel>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Breakdown"
          description="Stages, outcomes and deadlines side by side."
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="Stage value" description="Expected value in each stage">
            <HorizontalBars
              rows={stageAmounts}
              format={(value) => currency.format(value)}
            />
          </Panel>
          <Panel
            title="Conversion rate"
            description="Won out of all opportunities"
          >
            <div className="flex items-center gap-4">
              <RadialGauge value={conversion} label="Conversion rate" />
              <div className="min-w-0 space-y-2 text-sm">
                <p className="font-medium tabular-nums">
                  {currency.format(wonValue)} won
                </p>
                <p className="text-muted-foreground">
                  From {items.length} opportunities
                </p>
              </div>
            </div>
          </Panel>
          <Panel title="Task deadlines" description="Open tasks by due month">
            <BarChart
              values={taskDue}
              labels={monthLabels}
              format={(value) => `${value} tasks`}
            />
          </Panel>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Reports"
          description="Where leads come from and how work is tracked."
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel title="Lead sources" description="Opportunities by source">
            <HorizontalBars
              rows={sourceRows}
              format={(value) => String(value)}
            />
          </Panel>
          <Panel title="Task status" description="Open against finished">
            <DonutChart segments={taskSegments} label="Task status" />
          </Panel>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 text-sm ring-1 ring-foreground/10">
        <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <Link2Icon className="size-4 shrink-0" aria-hidden="true" />
          <span>More reports appear as you connect your sources.</span>
        </div>
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 text-foreground underline"
          render={<Link href={routes.channels} />}
          nativeButton={false}
        >
          Manage connections <ArrowUpRightIcon className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
