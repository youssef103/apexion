"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { Settings2Icon } from "lucide-react";
import { toast } from "sonner";
import { AreaChart } from "@/components/dashboard/dashboard-charts";
import { cn } from "@/lib/utils";
import {
  ADS_SAMPLE,
  formatCurrency,
  formatNumber,
  formatPercent,
  isoDateDaysAgo,
  sampleDayWindow,
  type AdCampaign,
  type AdProvider,
  type CampaignStatus,
  type DailyPoint,
} from "./sample-data";
import {
  ColumnsMenu,
  DateRangePicker,
  FeedbackButton,
  ReportCard,
  ReportPagination,
  ReportSearch,
  SampleDataNotice,
  SortableHeader,
  sortRows,
  toggleSort,
  type DateRange,
  type ReportColumn,
  type SortState,
} from "./table-parts";

type TrendKey = "clicks" | "cost" | "conversions";

const getConfig = (
  t: (key: string) => string,
): Record<
  AdProvider,
  {
    title: string;
    integration: string;
    charts: readonly { key: TrendKey; label: string }[];
  }
> => ({
  google: {
    title: t("ads.googleTitle"),
    integration: t("ads.googleIntegration"),
    charts: [
      { key: "clicks", label: t("ads.clicks") },
      { key: "cost", label: t("ads.cost") },
      { key: "conversions", label: t("ads.conversions") },
    ],
  },
  meta: {
    title: t("ads.metaTitle"),
    integration: t("ads.metaIntegration"),
    charts: [
      { key: "clicks", label: t("ads.clicks") },
      { key: "cost", label: t("ads.cost") },
      { key: "conversions", label: t("ads.conversions") },
    ],
  },
});

const getColumns = (
  t: (key: string) => string,
): readonly ReportColumn<AdCampaign>[] => [
  {
    id: "campaign",
    label: t("ads.campaign"),
    value: (row) => row.name,
  },
  {
    id: "date",
    label: t("common.date"),
    value: (row) => isoDateDaysAgo(row.day),
  },
  {
    id: "status",
    label: t("common.status"),
    value: (row) => row.status,
  },
  {
    id: "clicks",
    label: t("ads.clicks"),
    numeric: true,
    value: (row) => row.clicks,
  },
  { id: "cost", label: t("ads.cost"), numeric: true, value: (row) => row.cost },
  {
    id: "revenue",
    label: t("ads.revenue"),
    numeric: true,
    value: (row) => row.revenue,
  },
  { id: "roi", label: t("ads.roi"), numeric: true, value: (row) => row.roi },
  { id: "cpc", label: t("ads.cpc"), numeric: true, value: (row) => row.cpc },
  { id: "ctr", label: t("ads.ctr"), numeric: true, value: (row) => row.ctr },
  {
    id: "sales",
    label: t("ads.sales"),
    numeric: true,
    value: (row) => row.sales,
  },
  { id: "cps", label: t("ads.cps"), numeric: true, value: (row) => row.cps },
  {
    id: "leads",
    label: t("ads.leads"),
    numeric: true,
    value: (row) => row.leads,
  },
  { id: "cpl", label: t("ads.cpl"), numeric: true, value: (row) => row.cpl },
  {
    id: "impressions",
    label: t("ads.impressions"),
    numeric: true,
    value: (row) => row.impressions,
  },
  {
    id: "averageRevenue",
    label: t("ads.averageRevenue"),
    numeric: true,
    value: (row) => row.averageRevenue,
  },
];

const PAGE_SIZE = 15;

function StatusPill({ status }: { status: CampaignStatus }) {
  const t = useTranslations("reports");
  switch (status) {
    case "Active":
      return (
        <Badge
          variant="outline"
          className="border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
        >
          {t("ads.active")}
        </Badge>
      );
    case "Paused":
      return (
        <Badge
          variant="outline"
          className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300"
        >
          {t("ads.paused")}
        </Badge>
      );
    case "Ended":
      return (
        <Badge variant="outline" className="text-muted-foreground">
          {t("ads.ended")}
        </Badge>
      );
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function cellText(column: ReportColumn<AdCampaign>, row: AdCampaign): string {
  const value = column.value(row);
  switch (column.id) {
    case "cost":
    case "cpc":
    case "cps":
    case "cpl":
    case "averageRevenue":
      return formatCurrency(Number(value));
    case "roi":
    case "ctr":
      return formatPercent(Number(value));
    case "revenue":
      return formatCurrency(Number(value));
    default:
      return typeof value === "number" ? formatNumber(value) : value;
  }
}

function chartPoints(points: readonly DailyPoint[]): DailyPoint[] {
  if (points.length <= 12) return [...points];
  const step = Math.ceil(points.length / 12);
  return points.filter(
    (_, index) => index % step === 0 || index === points.length - 1,
  );
}

/**
 * Google Ads / Meta Ads report. Both tabs use the same GHL-style layout and
 * control set; only the title, chart totals and sample rows differ.
 */
export function AdsReport({ provider }: { provider: AdProvider }) {
  const t = useTranslations("reports");
  const config = getConfig(t)[provider];
  const COLUMNS = useMemo(() => getColumns(t), [t]);
  const [range, setRange] = useState<DateRange>({
    from: isoDateDaysAgo(29),
    to: isoDateDaysAgo(0),
  });
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>(null);
  const [page, setPage] = useState(1);
  const [visibleIds, setVisibleIds] = useState<readonly string[]>(() =>
    COLUMNS.map((column) => column.id),
  );
  const [selected, setSelected] = useState<AdCampaign | null>(null);

  const { fromDay, toDay } = sampleDayWindow(range.from, range.to);
  const sample = ADS_SAMPLE[provider];
  const inRange = useMemo(
    () =>
      sample.campaigns.filter((row) => row.day >= fromDay && row.day <= toDay),
    [sample, fromDay, toDay],
  );

  const stats = useMemo(() => {
    const clicks = inRange.reduce((sum, row) => sum + row.clicks, 0);
    const cost = inRange.reduce((sum, row) => sum + row.cost, 0);
    const leads = inRange.reduce((sum, row) => sum + row.leads, 0);
    const sales = inRange.reduce((sum, row) => sum + row.sales, 0);
    return {
      clientSpends: cost,
      averageCpc: clicks > 0 ? cost / clicks : 0,
      costPerConversion: leads > 0 ? cost / leads : 0,
      spendPerConversion: sales > 0 ? cost / sales : 0,
      conversionRate: clicks > 0 ? ((leads + sales) / clicks) * 100 : 0,
    };
  }, [inRange]);

  const query = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      query === ""
        ? inRange
        : inRange.filter((row) =>
            JSON.stringify(row).toLowerCase().includes(query),
          ),
    [inRange, query],
  );
  const sorted = useMemo(
    () => sortRows(filtered, COLUMNS, sort),
    [filtered, COLUMNS, sort],
  );
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = sorted.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const visibleColumns = COLUMNS.filter((column) =>
    visibleIds.includes(column.id),
  );

  const changeRange = (next: DateRange) => {
    setRange(next);
    setPage(1);
  };
  const changeSort = (columnId: string) => {
    setSort((current) => toggleSort(current, columnId));
    setPage(1);
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
            {config.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("ads.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FeedbackButton report={config.title} />
          <DateRangePicker value={range} onChange={changeRange} />
        </div>
      </div>

      <SampleDataNotice provider={config.integration} />

      <div className="grid gap-3 md:grid-cols-3">
        {config.charts.map((chart) => {
          const points = chartPoints(
            sample[chart.key].filter(
              (point) => point.day >= fromDay && point.day <= toDay,
            ),
          );
          const values = points.map((point) => point.value);
          const format = chart.key === "cost" ? formatCurrency : formatNumber;
          return (
            <ReportCard
              key={chart.key}
              title={chart.label}
              action={
                <span className="text-lg font-semibold tracking-[-0.03em] tabular-nums">
                  {format(values.reduce((sum, value) => sum + value, 0))}
                </span>
              }
            >
              <AreaChart
                values={values.length > 0 ? values : [0]}
                labels={
                  points.length > 0 ? points.map((point) => point.label) : ["—"]
                }
                format={format}
              />
            </ReportCard>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <ReportCard
          title={t("ads.clientSpends")}
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("ads.clientSpendsSettings")}
              onClick={() => toast.info(t("ads.spendSettingsToast"))}
            >
              <Settings2Icon />
            </Button>
          }
        >
          <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
            {formatCurrency(stats.clientSpends)}
          </p>
        </ReportCard>
        <ReportCard title={t("ads.averageCpc")}>
          <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
            {formatCurrency(stats.averageCpc)}
          </p>
        </ReportCard>
        <ReportCard title={t("ads.costPerConversion")}>
          <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
            {formatCurrency(stats.costPerConversion)}
          </p>
        </ReportCard>
        <ReportCard title={t("ads.spendPerConversion")}>
          <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
            {formatCurrency(stats.spendPerConversion)}
          </p>
        </ReportCard>
        {provider === "google" ? (
          <ReportCard title={t("builder.conversionRate")}>
            <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
              {formatPercent(stats.conversionRate)}
            </p>
          </ReportCard>
        ) : null}
      </div>

      <Card className="py-0">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <ReportSearch
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t("table.typeToSearch")}
            label={t("ads.searchCampaigns")}
          />
          <ColumnsMenu
            columns={COLUMNS}
            visibleIds={visibleIds}
            onChange={setVisibleIds}
          />
          <span className="ms-auto text-xs text-muted-foreground">
            {t("icu.campaignCount", {
              count: sorted.length,
              plural: sorted.length === 1 ? "" : "s",
            })}
          </span>
        </div>
        <Table aria-label={t("icu.actionsFor", { name: config.title })}>
          <TableHeader>
            <TableRow>
              {visibleColumns.map((column) => (
                <SortableHeader
                  key={column.id}
                  label={column.label}
                  columnId={column.id}
                  sort={sort}
                  onSort={changeSort}
                  numeric={column.numeric}
                />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={Math.max(1, visibleColumns.length)}
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  {t("ads.noMatch")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {visibleColumns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn(column.numeric && "text-end tabular-nums")}
                    >
                      {column.id === "campaign" ? (
                        <a
                          href={`#campaign-${row.id}`}
                          onClick={(event) => {
                            event.preventDefault();
                            setSelected(row);
                          }}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          {row.name}
                        </a>
                      ) : column.id === "status" ? (
                        <StatusPill status={row.status} />
                      ) : column.id === "averageRevenue" ? (
                        formatCurrency(row.averageRevenue)
                      ) : (
                        cellText(column, row)
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <ReportPagination
          total={sorted.length}
          page={currentPage}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          noun="campaigns"
        />
      </Card>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected?.name ?? t("ads.campaign")}</DialogTitle>
            <DialogDescription>
              Sample campaign details from {config.integration}. No external
              account data is used.
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {[
                [t("common.status"), selected.status],
                [t("common.date"), isoDateDaysAgo(selected.day)],
                [t("ads.impressions"), formatNumber(selected.impressions)],
                [t("ads.clicks"), formatNumber(selected.clicks)],
                [t("ads.cost"), formatCurrency(selected.cost)],
                [t("ads.revenue"), formatCurrency(selected.revenue)],
                [t("ads.leads"), formatNumber(selected.leads)],
                [t("ads.sales"), formatNumber(selected.sales)],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default AdsReport;
