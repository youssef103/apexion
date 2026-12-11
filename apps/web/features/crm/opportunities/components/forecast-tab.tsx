"use client";
import {
  LoadingRegion,
  SkeletonCards,
  SkeletonTable,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3Icon,
  ClockIcon,
  Loader2Icon,
  Settings2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import {
  type CrmForecast,
  type CrmOpportunityStatus,
  type CrmSettings,
} from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatMoney } from "@/features/crm/opportunities/lib/format-money";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

type CrmForecastDataQuality = CrmForecast["dataQuality"];
type CrmForecastRiskBucket = CrmForecast["atRisk"][number];
type CrmForecastRow = CrmForecast["rows"][number];

const ALL_PIPELINES = "__all__";

const STATUS_LABELS = (
  t: (key: string) => string,
): Record<CrmOpportunityStatus, string> => ({
  open: t("open"),
  won: t("won"),
  lost: t("lost"),
  abandon: t("abandon"),
});

type GroupBy = "status" | "risk";

export default function ForecastTab() {
  const t = useTranslations("crm");
  const [pipelineId, setPipelineId] = useState<string | undefined>(undefined);
  const [groupBy, setGroupBy] = useState<GroupBy>("status");
  const [riskOpen, setRiskOpen] = useState(false);

  const pipelinesQuery = useQuery(orpc.crm.listPipelines.queryOptions());
  const settingsQuery = useQuery(orpc.crm.getSettings.queryOptions());
  const forecastQuery = useQuery(
    orpc.crm.getForecast.queryOptions({
      input: { pipelineId: pipelineId ?? undefined },
    }),
  );

  const pipelines = pipelinesQuery.data?.pipelines ?? [];
  const forecast = forecastQuery.data;
  const settings = settingsQuery.data;

  const chartData = useMemo(() => {
    if (!forecast) return [];
    if (groupBy === "risk") {
      return forecast.atRisk.map((bucket) => ({
        label: bucket.label,
        value: bucket.amount,
      }));
    }
    return forecast.rows.map((row) => ({
      label: STATUS_LABELS(t)[row.status],
      value: row.expectedRevenue,
    }));
  }, [forecast, groupBy, t]);

  const loading = forecastQuery.isPending;
  const error = forecastQuery.error
    ? crmErrorMessage(forecastQuery.error, t("couldnTLoadTheForecast"))
    : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={pipelineId ?? ALL_PIPELINES}
            onValueChange={(value) =>
              setPipelineId(
                value === ALL_PIPELINES ? undefined : (value ?? undefined),
              )
            }
          >
            <SelectTrigger className="w-52" aria-label={t("pipeline")}>
              <SelectValue>
                {(value: unknown) =>
                  value === ALL_PIPELINES
                    ? t("allPipelines")
                    : (pipelines.find((pipeline) => pipeline.id === value)
                        ?.name ?? t("allPipelines"))
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PIPELINES}>{t("allPipelines")}</SelectItem>
              {pipelines.map((pipeline) => (
                <SelectItem key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={groupBy}
            onValueChange={(value) => {
              if (value === "status" || value === "risk") setGroupBy(value);
            }}
          >
            <SelectTrigger className="w-40" aria-label={t("groupBy")}>
              <SelectValue>
                {(value: unknown) =>
                  value === "risk" ? t("groupByRiskLevel") : t("groupByStatus")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="status">{t("groupByStatus")}</SelectItem>
              <SelectItem value="risk">{t("groupByRiskLevel")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {settings ? (
          <RiskSettingsButton
            settings={settings}
            onOpen={() => setRiskOpen(true)}
          />
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <LoadingRegion label={t("loadingForecast")} className="space-y-5">
          <SkeletonCards count={4} className="grid-cols-2 lg:grid-cols-4" />
          <SkeletonTable rows={4} />
        </LoadingRegion>
      ) : !forecast ? (
        <p className="text-sm text-muted-foreground">
          {t("noForecastIsAvailableYet")}
        </p>
      ) : (
        <Tabs defaultValue="summary">
          <TabsList variant="line">
            <TabsTrigger value="summary">{t("summary")}</TabsTrigger>
            <TabsTrigger value="forecast">{t("forecast")}</TabsTrigger>
          </TabsList>
          <TabsContent value="summary" className="mt-4 flex flex-col gap-5">
            <section aria-label={t("forecastAtAGlance")}>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10 lg:grid-cols-4">
                <KpiCard
                  label={t("maxPotential")}
                  value={formatMoney(
                    forecast.maxPotentialRevenue,
                    forecast.currency,
                  )}
                />
                <KpiCard
                  label={t("expected")}
                  value={formatMoney(
                    forecast.expectedRevenue,
                    forecast.currency,
                  )}
                />
                <KpiCard
                  label={t("won")}
                  value={formatMoney(forecast.wonRevenue, forecast.currency)}
                />
                <KpiCard
                  label={t("openOpportunities")}
                  value={String(forecast.openOpportunities)}
                />
              </dl>
            </section>

            <section
              aria-label={t("forecastChart")}
              className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
            >
              <div className="mb-4 flex items-center gap-2">
                <BarChart3Icon
                  className="size-4 text-muted-foreground"
                  aria-hidden
                />
                <h2 className="text-sm font-semibold tracking-[-0.01em]">
                  {groupBy === "risk"
                    ? t("revenueByRiskLevel")
                    : t("expectedRevenueByStatus")}
                </h2>
              </div>
              <BarChart data={chartData} currency={forecast.currency} />
            </section>

            <AtRisk
              buckets={forecast.atRisk}
              currency={forecast.currency}
              onAdjust={() => setRiskOpen(true)}
            />
            <DataQuality quality={forecast.dataQuality} />
            <StatusTable rows={forecast.rows} currency={forecast.currency} />
          </TabsContent>
          <TabsContent value="forecast" className="mt-4">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-muted/30 px-6 py-16 text-center">
              <ClockIcon className="size-6 text-muted-foreground" aria-hidden />
              <h2 className="text-sm font-semibold tracking-[-0.01em]">
                {t("noForecastTimelineYet")}
              </h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                {t("theSummaryViewShowsTheCurrentSnapshotFromYourOpportuniti")}
              </p>
            </div>
          </TabsContent>
        </Tabs>
      )}

      <RiskSettingsDialog
        open={riskOpen}
        onOpenChange={setRiskOpen}
        highSlips={settings?.riskHighSlips ?? 2}
        highDays={settings?.riskHighDays ?? 14}
        mediumSlips={settings?.riskMediumSlips ?? 1}
        mediumDays={settings?.riskMediumDays ?? 7}
      />
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-4 py-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-xl font-semibold tracking-[-0.02em] tabular-nums">
        {value}
      </dd>
    </div>
  );
}

function BarChart({
  data,
  currency,
}: {
  data: { label: string; value: number }[];
  currency: string;
}) {
  const t = useTranslations("crm");
  if (data.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-8 text-center text-sm text-muted-foreground">
        {t("nothingToChartYet")}
      </p>
    );
  }
  const max = Math.max(1, ...data.map((entry) => entry.value));
  return (
    <div
      className="flex flex-col gap-3"
      role="img"
      aria-label={t("forecastBarChart")}
    >
      {data.map((entry) => (
        <div
          key={entry.label}
          className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3"
        >
          <span className="truncate text-sm text-muted-foreground">
            {entry.label}
          </span>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
              style={{
                width: `${Math.max(entry.value > 0 ? 2 : 0, (entry.value / max) * 100)}%`,
              }}
            />
          </div>
          <span className="text-end text-sm font-medium tabular-nums">
            {formatMoney(entry.value, currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

function AtRisk({
  buckets,
  currency,
  onAdjust,
}: {
  buckets: CrmForecastRiskBucket[];
  currency: string;
  onAdjust: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <section
      aria-label={t("atRiskOpportunities")}
      className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <TriangleAlertIcon
            className="size-4 text-muted-foreground"
            aria-hidden
          />
          <h2 className="text-sm font-semibold tracking-[-0.01em]">
            {t("atRiskOpportunities")}
          </h2>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onAdjust}>
          <Settings2Icon data-icon="inline-start" aria-hidden />

          {t("adjustRiskSettings")}
        </Button>
      </div>
      {buckets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("noAtRiskOpportunities")}
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {buckets.map((bucket) => (
            <div
              key={bucket.key}
              className="rounded-lg bg-muted/40 p-3 ring-1 ring-foreground/10"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{bucket.label}</span>
                <Badge variant="secondary" className="tabular-nums">
                  {bucket.count}
                </Badge>
              </div>
              <p className="mt-1 text-lg font-semibold tracking-[-0.02em] tabular-nums">
                {formatMoney(bucket.amount, currency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {bucket.rule}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DataQuality({ quality }: { quality: CrmForecastDataQuality }) {
  const t = useTranslations("crm");
  const items = [
    { label: t("missingCloseDate"), value: quality.missingCloseDate },
    { label: t("missingValue"), value: quality.missingValue },
    { label: t("overdue"), value: quality.overdue },
  ];
  return (
    <section
      aria-label={t("dataQuality")}
      className="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2 className="mb-3 text-sm font-semibold tracking-[-0.01em]">
        {t("dataQualityChecks")}
      </h2>
      <dl className="grid gap-2 sm:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2"
          >
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd
              className={`text-sm font-semibold tabular-nums ${
                item.value > 0 ? "text-destructive" : ""
              }`}
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function StatusTable({
  rows,
  currency,
}: {
  rows: CrmForecastRow[];
  currency: string;
}) {
  const t = useTranslations("crm");
  const cols = useTableColumns("crm-forecast-by-status", [
    { id: "status", label: t("status"), locked: true },
    { id: "opportunities", label: t("opportunities") },
    { id: "maxPotentialRevenue", label: t("maxPotentialRevenue") },
    { id: "expectedRevenue", label: t("expectedRevenue") },
    { id: "wonRevenue", label: t("wonRevenue") },
    { id: "totalPotential", label: t("totalPotential") },
  ]);
  return (
    <section
      aria-label={t("forecastByStatus")}
      className="overflow-hidden rounded-xl border bg-background"
    >
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="text-sm font-semibold tracking-[-0.01em]">
          {t("forecastByStatus")}
        </h2>
        <ManageFieldsButton manager={cols.managerProps} />
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("status")}</TableHead>
              {cols.isVisible("opportunities") && (
                <TableHead className="text-end">{t("opportunities")}</TableHead>
              )}
              {cols.isVisible("maxPotentialRevenue") && (
                <TableHead className="text-end">
                  {t("maxPotentialRevenue")}
                </TableHead>
              )}
              {cols.isVisible("expectedRevenue") && (
                <TableHead className="text-end">
                  {t("expectedRevenue")}
                </TableHead>
              )}
              {cols.isVisible("wonRevenue") && (
                <TableHead className="text-end">{t("wonRevenue")}</TableHead>
              )}
              {cols.isVisible("totalPotential") && (
                <TableHead className="text-end">
                  {t("totalPotential")}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={cols.visibleIds.length}
                  className="h-24 text-center text-sm text-muted-foreground"
                >
                  {t("noOpportunitiesToSummarizeYet")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.status}>
                  <TableCell className="font-medium">
                    {STATUS_LABELS(t)[row.status]}
                  </TableCell>
                  {cols.isVisible("opportunities") && (
                    <TableCell className="text-end tabular-nums">
                      {row.opportunities}
                    </TableCell>
                  )}
                  {cols.isVisible("maxPotentialRevenue") && (
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.maxPotentialRevenue, currency)}
                    </TableCell>
                  )}
                  {cols.isVisible("expectedRevenue") && (
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.expectedRevenue, currency)}
                    </TableCell>
                  )}
                  {cols.isVisible("wonRevenue") && (
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(row.wonRevenue, currency)}
                    </TableCell>
                  )}
                  {cols.isVisible("totalPotential") && (
                    <TableCell className="text-end font-medium tabular-nums">
                      {formatMoney(row.totalPotential, currency)}
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function RiskSettingsButton({
  settings,
  onOpen,
}: {
  settings: {
    riskHighSlips: number;
    riskHighDays: number;
    riskMediumSlips: number;
    riskMediumDays: number;
  };
  onOpen: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <p className="text-xs text-muted-foreground">
      {t("riskSummary", {
        highSlips: settings.riskHighSlips,
        highDays: settings.riskHighDays,
        mediumSlips: settings.riskMediumSlips,
        mediumDays: settings.riskMediumDays,
      })}{" "}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0"
        onClick={onOpen}
      >
        {t("adjust")}
      </Button>
    </p>
  );
}

type RiskValues = {
  highSlips: number;
  highDays: number;
  mediumSlips: number;
  mediumDays: number;
};

function RiskSettingsDialog({
  open,
  onOpenChange,
  highSlips,
  highDays,
  mediumSlips,
  mediumDays,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  highSlips: number;
  highDays: number;
  mediumSlips: number;
  mediumDays: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <RiskSettingsForm
          initial={{ highSlips, highDays, mediumSlips, mediumDays }}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  );
}

function RiskSettingsForm({
  initial,
  onClose,
}: {
  initial: RiskValues;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [values, setValues] = useState<RiskValues>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setNumber(key: keyof RiskValues, raw: string) {
    const parsed = Number(raw);
    setValues((current) => ({
      ...current,
      [key]: Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1,
    }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    const [failure, saved] = await safe(client.crm.updateRiskSettings(values));
    setSaving(false);
    if (!saved) {
      setError(
        crmErrorMessage(failure, t("couldnTSaveTheseRiskSettingsTryAgain")),
      );
      return;
    }
    queryClient.setQueryData<CrmSettings>(
      orpc.crm.getSettings.queryKey(),
      (current) =>
        current
          ? {
              ...current,
              riskHighSlips: saved.highSlips,
              riskHighDays: saved.highDays,
              riskMediumSlips: saved.mediumSlips,
              riskMediumDays: saved.mediumDays,
            }
          : current,
    );
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.getForecast.key(),
    });
    onClose();
  }

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{t("adjustRiskSettings")}</DialogTitle>
        <DialogDescription>
          {t("anOpportunityIsAtRiskWhenItsCloseDateSlipsPastTheSetNumb")}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 py-2 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="risk-high-slips">
            {t("highRiskSlips")}
          </FieldLabel>
          <Input
            id="risk-high-slips"
            type="number"
            min={1}
            value={values.highSlips}
            onChange={(event) => setNumber("highSlips", event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="risk-high-days">{t("highRiskDays")}</FieldLabel>
          <Input
            id="risk-high-days"
            type="number"
            min={1}
            value={values.highDays}
            onChange={(event) => setNumber("highDays", event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="risk-medium-slips">
            {t("mediumRiskSlips")}
          </FieldLabel>
          <Input
            id="risk-medium-slips"
            type="number"
            min={1}
            value={values.mediumSlips}
            onChange={(event) => setNumber("mediumSlips", event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="risk-medium-days">
            {t("mediumRiskDays")}
          </FieldLabel>
          <Input
            id="risk-medium-days"
            type="number"
            min={1}
            value={values.mediumDays}
            onChange={(event) => setNumber("mediumDays", event.target.value)}
          />
        </Field>
      </div>
      <FieldDescription>
        {t("theAtRiskBucketsOnTheSummaryUpdateWhenYouSave")}
      </FieldDescription>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          {t("saveSettings")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
