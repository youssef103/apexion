"use client";

import { useLocale, useTranslations } from "next-intl";
import { ProviderLogo } from "@/components/ui/provider-logo";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  EllipsisIcon,
  Link2Icon,
  PlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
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
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";
import { DashboardWidgetGrid } from "./dashboard-widget-grid";
import { DashboardLayoutPicker } from "./dashboard-layout-picker";
import { dashboardWidgets } from "@/lib/dashboard/widget-layout";
import {
  dashboardRangeSchema,
  type DashboardLayout,
  type DashboardReport,
  type PersonalDashboardLayouts,
} from "@systemcraft/shared";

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

function ConnectorCard({
  title,
  description,
  connectLabel,
  href,
  metric,
  manageLabel,
  failedLabel,
  connectedLabel,
  logos,
}: {
  logos?: readonly string[];
  title: string;
  description: string;
  connectLabel: string;
  href: string;
  metric?: { label: string; detail: string } | null;
  manageLabel: string;
  failedLabel?: string;
  connectedLabel?: string;
}) {
  return (
    <Card>
      <CardHeader>
        {logos?.length ? (
          <div aria-hidden className="mb-1 flex items-center gap-1.5">
            {logos.map((id) => (
              <ProviderLogo key={id} provider={id} size={20} />
            ))}
          </div>
        ) : null}
        <CardTitle className="text-[15px] leading-snug font-medium">
          {title}
        </CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
          <div>
            <p className="font-medium text-foreground">
              {metric?.label ?? failedLabel ?? connectedLabel ?? connectLabel}
            </p>
            {metric ? <p className="text-xs">{metric.detail}</p> : null}
          </div>
          <Link
            href={href}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {metric || failedLabel || connectedLabel
              ? manageLabel
              : connectLabel}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

const connectorVisibilityEvent = "dashboard-connector-visibility";

function subscribeToConnectorVisibility(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(connectorVisibilityEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(connectorVisibilityEvent, notify);
  };
}

export function DashboardScreen({ asOf }: { asOf: number }) {
  const locale = useLocale();
  const t = useTranslations("dashboard.overview");
  const queryClient = useQueryClient();
  const { data: viewer } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const visibilityKey = `systemcraft:dashboard:hide-unconnected:${viewer.workspace.id}:${viewer.owner.id}`;
  const visibilityId = useId();
  const [unpersistedVisibility, setUnpersistedVisibility] = useState<
    boolean | null
  >(null);
  const storedVisibility = useSyncExternalStore(
    subscribeToConnectorVisibility,
    () => {
      try {
        return window.localStorage.getItem(visibilityKey) === "true";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const hideUnconnected = unpersistedVisibility ?? storedVisibility;
  const [range, setRange] = useState<DashboardReport["range"]>("30");
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const { data: emailProviders } = useQuery({
    ...orpc.marketing.emailProviders.queryOptions({ input: {} }),
    enabled: features.marketingEmails,
  });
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
  const adsDisconnected =
    !features.adManager || (adStats?.status === "disconnected" && !adsFailed);
  const emailDisconnected =
    !features.marketingEmails || emailProviders?.length === 0;
  const connectors = [
    {
      titleKey: "adsTitle",
      descriptionKey: "adsDescription",
      logos: ["meta", "google", "linkedin"],
      disconnected: adsDisconnected,
    },
    {
      titleKey: "googleBusinessTitle",
      descriptionKey: "googleBusinessDescription",
      logos: ["gbp"],
      disconnected: true,
    },
    {
      titleKey: "emailTitle",
      descriptionKey: "emailDescription",
      disconnected: emailDisconnected,
    },
    {
      titleKey: "analyticsTitle",
      descriptionKey: "analyticsDescription",
      disconnected: true,
    },
  ] as const;
  const visibleConnectors = connectors.filter(
    ({ disconnected }) => !hideUnconnected || !disconnected,
  );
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
  const personal = useQuery(orpc.dashboard.getPersonalLayouts.queryOptions());
  const savedPersonal = personal.data;
  const active = savedPersonal?.layouts.find(
    ({ id }) => id === savedPersonal.activeId,
  );
  const [draft, setDraft] = useState<{
    layout: DashboardLayout;
    activeId: string | null;
    revision: number | null;
  } | null>(null);
  const editing = draft !== null;
  const layout = draft?.layout ?? active?.layout ?? savedLayout;
  const widgets = dashboardWidgets(layout.widgets);
  const note = layout.note;
  const canEdit =
    Boolean(active) || viewer.capabilities.includes("settings.manage");
  const updateLayout = useMutation({
    mutationFn: (input: Parameters<typeof client.dashboard.updateLayout>[0]) =>
      client.dashboard.updateLayout(input),
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.dashboard.getLayout.queryKey(), saved);
      setDraft(null);
    },
  });
  const updatePersonal = useMutation({
    mutationFn: (next: PersonalDashboardLayouts) =>
      client.dashboard.updatePersonalLayouts(next),
    onSuccess: async (saved) => {
      const queryKey = orpc.dashboard.getPersonalLayouts.queryKey();
      if (saved) queryClient.setQueryData(queryKey, saved);
      else await queryClient.invalidateQueries({ queryKey });
    },
  });
  const saving = updateLayout.isPending || updatePersonal.isPending;

  async function applyPersonal(next: PersonalDashboardLayouts) {
    const saved = await updatePersonal.mutateAsync(next).catch(() => null);
    if (!saved) return false;
    setDraft(null);
    return true;
  }

  function saveDraft() {
    if (!draft || saving || staleDraft) return;
    if (!draft.activeId) {
      updateLayout.mutate(reportLayout);
      return;
    }
    if (!savedPersonal?.layouts.some(({ id }) => id === draft.activeId)) return;
    void applyPersonal({
      ...savedPersonal,
      activeId: draft.activeId,
      layouts: savedPersonal.layouts.map((entry) =>
        entry.id === draft.activeId
          ? { ...entry, layout: reportLayout }
          : entry,
      ),
    });
  }
  const [shareCopied, setShareCopied] = useState(false);
  function startEditing() {
    updateLayout.reset();
    updatePersonal.reset();
    setDraft({
      layout: { widgets, note },
      activeId: active?.id ?? null,
      revision: active ? (savedPersonal?.revision ?? null) : null,
    });
  }
  const widgetAvailability = {
    tasks: true,
    appointments: features.appointments,
    inbox:
      features.inbox && viewer.capabilities.includes("conversations.manage"),
  };
  const activityInput = {
    appointments:
      widgetAvailability.appointments &&
      widgets.some(({ id, visible }) => id === "appointments" && visible),
    inbox:
      widgetAvailability.inbox &&
      widgets.some(({ id, visible }) => id === "inbox" && visible),
  };
  const activity = useQuery({
    ...orpc.dashboard.getWidgetActivity.queryOptions({ input: activityInput }),
    enabled: activityInput.appointments || activityInput.inbox,
    refetchInterval: 30_000,
  });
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
  const reportLayout: DashboardLayout = { note, widgets };
  const taskDueSoon = pendingTasks.filter(
    ({ dueAt }) =>
      dueAt &&
      Date.parse(dueAt) >= asOf &&
      Date.parse(dueAt) < asOf + 7 * 86_400_000,
  ).length;
  const taskOverdue = pendingTasks.filter(
    ({ dueAt }) => dueAt && Date.parse(dueAt) < asOf,
  ).length;
  const appointmentCounts = activityInput.appointments
    ? activity.data?.appointments
    : null;
  const inboxCounts = activityInput.inbox ? activity.data?.inbox : null;
  const activityWidgets = {
    tasks: {
      href: routes.crmTasks,
      description: t("activity.tasksHint"),
      counts: [
        [t("activity.openTasks"), pendingTasks.length],
        [t("activity.overdue"), taskOverdue],
        [t("activity.dueSoon"), taskDueSoon],
      ],
    },
    appointments: {
      href: routes.appointments,
      description: t("activity.appointmentsHint"),
      counts: appointmentCounts
        ? [
            [t("activity.nextDay"), appointmentCounts.nextDay],
            [t("activity.nextWeek"), appointmentCounts.nextWeek],
          ]
        : null,
    },
    inbox: {
      href: routes.inbox,
      description: t("activity.inboxHint"),
      counts: inboxCounts
        ? [
            [t("activity.waiting"), inboxCounts.waiting],
            [t("activity.human"), inboxCounts.human],
            [t("activity.ai"), inboxCounts.ai],
          ]
        : null,
    },
  } satisfies Record<
    string,
    { href: string; description: string; counts: [string, number][] | null }
  >;
  const loadingActivity =
    activity.isPending && (activityInput.appointments || activityInput.inbox);
  const missingDraft = Boolean(
    draft?.activeId &&
    !savedPersonal?.layouts.some(({ id }) => id === draft.activeId),
  );
  const staleDraft = Boolean(
    draft?.activeId &&
    savedPersonal &&
    draft.revision !== savedPersonal.revision,
  );

  function renderActivityWidget(id: keyof typeof activityWidgets) {
    const { href, description, counts } = activityWidgets[id];
    return (
      <Panel title={t(`widget.${id}`)} description={description}>
        {counts ? (
          <dl className="space-y-2">
            {counts.map(([label, count]) => (
              <div
                key={label}
                className="flex items-baseline justify-between gap-2"
              >
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {formatCount.format(count)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t(
              widgetAvailability[id] && loadingActivity
                ? "activity.loading"
                : "activity.unavailable",
            )}
          </p>
        )}
        {widgetAvailability[id] ? (
          <Button
            variant="link"
            size="sm"
            className="mt-3 h-auto p-0"
            nativeButton={false}
            render={<Link href={localizedHref(href, locale)} />}
          >
            {t("activity.open", { widget: t(`widget.${id}`) })}{" "}
            <ArrowUpRightIcon aria-hidden />
          </Button>
        ) : null}
      </Panel>
    );
  }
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
          ...widgets
            .filter(({ visible }) => visible)
            .flatMap(({ id }) => {
              if (id !== "tasks" && id !== "appointments" && id !== "inbox")
                return [];
              const counts = activityWidgets[id].counts;
              return [
                {
                  id,
                  title: t(`widget.${id}`),
                  rows: counts
                    ? counts.map(([label, count]): [string, string] => [
                        label,
                        formatCount.format(count),
                      ])
                    : ([[t("activity.unavailable"), ""]] as [string, string][]),
                },
              ];
            }),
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
          {editing ? (
            <Button
              variant="outline"
              size="sm"
              type="button"
              disabled={saving || missingDraft || staleDraft}
              onClick={saveDraft}
            >
              {t("doneEditing")}
            </Button>
          ) : null}
          {editing ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setDraft(null);
                updateLayout.reset();
                updatePersonal.reset();
              }}
            >
              {t("editor.cancel")}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={t("actions")}
                  title={t("actions")}
                />
              }
            >
              <EllipsisIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && !editing ? (
                <>
                  <DropdownMenuItem disabled={saving} onClick={startEditing}>
                    {t("editDashboard")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem
                disabled={exportReport.isPending || loadingActivity}
                onClick={() => exportReport.mutate("preview")}
              >
                {t("previewReport")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={exportReport.isPending || loadingActivity}
                onClick={() => exportReport.mutate("pdf")}
              >
                {t("downloadPdf")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={exportReport.isPending || loadingActivity}
                onClick={() => exportReport.mutate("share")}
              >
                {t("shareDashboard")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {shareCopied ? (
            <span role="status" className="text-xs text-muted-foreground">
              {t("linkCopied")}
            </span>
          ) : null}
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

      {savedPersonal ? (
        <DashboardLayoutPicker
          saved={savedPersonal}
          current={reportLayout}
          editing={editing}
          pending={saving}
          onUpdate={applyPersonal}
        />
      ) : null}
      {updateLayout.isError ||
      exportReport.isError ||
      personal.isError ||
      updatePersonal.isError ||
      updatePersonal.data === null ||
      staleDraft ||
      missingDraft ? (
        <p role="alert" className="col-span-full text-sm text-destructive">
          {t(
            missingDraft
              ? "layouts.missing"
              : staleDraft
                ? "layouts.staleDraft"
                : updatePersonal.data === null
                  ? "layouts.conflict"
                  : personal.isError
                    ? "layouts.loadFailed"
                    : updateLayout.isError || updatePersonal.isError
                      ? "layoutSaveFailed"
                      : "reportFailed",
          )}
        </p>
      ) : null}
      {editing || note ? (
        <div className="col-span-full rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/10">
          <div className="flex flex-col gap-2 text-sm font-medium">
            <span id="dashboard-sticky-note-label">{t("stickyNote")}</span>
            {editing ? (
              <RichTextEditor
                ai="note"
                value={note}
                labelledBy="dashboard-sticky-note-label"
                ariaLabel={t("stickyNote")}
                placeholder={t("stickyNotePlaceholder")}
                minHeight="4rem"
                disabled={saving}
                maxHtmlLength={2000}
                onChange={(next) =>
                  setDraft(
                    (current) =>
                      current && {
                        ...current,
                        layout: { ...current.layout, note: next },
                      },
                  )
                }
              />
            ) : (
              <RichTextContent html={note} className="font-normal" />
            )}
          </div>
        </div>
      ) : null}

      <DashboardWidgetGrid
        widgets={widgets}
        editing={editing}
        pending={saving}
        availability={widgetAvailability}
        onEdit={canEdit ? startEditing : undefined}
        onChange={(widgets) =>
          setDraft(
            (current) =>
              current && { ...current, layout: { ...current.layout, widgets } },
          )
        }
        content={{
          summary: (
            <div className="@container min-w-0">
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
          ),
          pipeline: (
            <section className="@container flex min-w-0 flex-col gap-4">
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
                      sizeClassName="size-48 max-w-full sm:size-52"
                      centerValueClassName="text-3xl"
                      stackedLegend
                    />
                  ) : (
                    <p className="py-4 text-sm text-muted-foreground">
                      {empty}
                    </p>
                  )}
                </Panel>
              </div>
            </section>
          ),
          performance: (
            <section className="@container flex min-w-0 flex-col gap-4">
              <SectionHeading
                title={t("performanceTitle")}
                description={t("performanceDescription")}
              />
              <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Panel
                  title={t("valueTitle")}
                  description={t("valueDescription")}
                >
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
                          {t("wonAmount", {
                            amount: currency.format(wonValue),
                          })}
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
          ),
          breakdown: (
            <section className="@container flex min-w-0 flex-col gap-4">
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
          ),
          tasks: renderActivityWidget("tasks"),
          appointments: renderActivityWidget("appointments"),
          inbox: renderActivityWidget("inbox"),
        }}
      />

      <section className="col-span-full flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeading
            title={t("connectionsTitle")}
            description={t("connectionsDescription")}
          />
          <label
            htmlFor={visibilityId}
            className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"
          >
            <Switch
              id={visibilityId}
              checked={hideUnconnected}
              onCheckedChange={(checked) => {
                try {
                  window.localStorage.setItem(visibilityKey, String(checked));
                  setUnpersistedVisibility(null);
                  window.dispatchEvent(new Event(connectorVisibilityEvent));
                } catch {
                  setUnpersistedVisibility(checked);
                }
              }}
            />
            {t("connector.hideUnconnected")}
          </label>
        </div>
        {visibleConnectors.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("connector.noneConnected")}
          </p>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {visibleConnectors.map((connector) => {
            const { titleKey, descriptionKey } = connector;
            return (
              <ConnectorCard
                key={titleKey}
                logos={"logos" in connector ? connector.logos : undefined}
                title={t(`connector.${titleKey}`)}
                description={t(`connector.${descriptionKey}`)}
                connectLabel={t("connector.connect")}
                manageLabel={t("connector.manage")}
                connectedLabel={
                  titleKey === "emailTitle" &&
                  features.marketingEmails &&
                  emailProviders?.length
                    ? t("connector.noEmailActivity")
                    : undefined
                }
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
                  !emailDisconnected &&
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
            );
          })}
        </div>
      </section>

      <div className="col-span-full flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 text-sm ring-1 ring-foreground/10">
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
