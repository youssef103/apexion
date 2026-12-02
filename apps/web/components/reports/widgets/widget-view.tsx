"use client";

import { useTranslations } from "next-intl";

import {
  AreaChart,
  BarChart,
  DonutChart,
  HorizontalBars,
  RadialGauge,
  type ChartSegment,
} from "@/components/dashboard/dashboard-charts";
import { THEME_OPTIONS, widgetDefinition } from "@/lib/reports/catalog";
import {
  computeWidgetData,
  pointsFromResult,
  segmentsFromResult,
  type ReportSourceData,
} from "@/lib/reports/metrics";
import type { ReportDataResult, ReportWidget } from "@/lib/reports/types";
import { cn } from "@/lib/utils";
import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import { DatabaseIcon } from "lucide-react";
import { DataTable, FunnelVisual } from "./report-charts";

const palette = [
  "var(--primary)",
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--chart-5)",
];

export type WidgetViewProps = {
  widget: ReportWidget;
  data?: ReportDataResult;
  loading?: boolean;
  unavailable?: boolean;
  /** Loaded local data; used when `data` is not supplied by the builder. */
  source?: ReportSourceData;
};

function formatValue(value: number, format?: string): string {
  if (format === "currency") {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(value);
  }
  if (format === "percent") {
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  }
  return value.toLocaleString();
}

function safeImageSrc(src: unknown): string | null {
  if (typeof src !== "string") return null;
  if (
    src.startsWith("/") ||
    src.startsWith("https://") ||
    src.startsWith("data:image/")
  ) {
    return src;
  }
  return null;
}

function safeColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const color = value.trim();
  if (
    /^#[0-9a-fA-F]{3,8}$/.test(color) ||
    /^var\(--[a-zA-Z0-9-]+\)$/.test(color) ||
    /^rgba?\([\d\s.,%]+\)$/.test(color)
  ) {
    return color;
  }
  return null;
}

function Unavailable({ description }: { description?: string }) {
  const t = useTranslations("reports");
  return (
    <div className="flex min-h-32 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 text-center">
      <DatabaseIcon
        className="size-5 text-muted-foreground"
        aria-hidden="true"
      />
      <p className="text-sm font-medium">{t("widget.noSource")}</p>
      <p className="max-w-56 text-xs text-muted-foreground">
        {description ?? t("widget.noSourceDescription")}
      </p>
    </div>
  );
}

function ResultBody({
  data,
  widget,
}: {
  data: ReportDataResult;
  widget: ReportWidget;
}) {
  const t = useTranslations("reports");
  const configFormat =
    typeof widget.config.format === "string" ? widget.config.format : "number";

  if (data.kind === "numeric") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-1.5">
        <span className="text-3xl font-semibold tracking-[-0.03em] tabular-nums">
          {formatValue(data.value, configFormat)}
        </span>
      </div>
    );
  }

  if (data.kind === "series") {
    const points = pointsFromResult(data);
    if (points.length === 0) return <Unavailable />;
    const labels = points.map((point) => point.label);
    const values = points.map((point) => point.value);
    const formatNumber = (value: number) => formatValue(value, configFormat);

    if (widget.type === "bar") {
      return <BarChart values={values} labels={labels} format={formatNumber} />;
    }
    if (widget.type === "donut") {
      return (
        <DonutChart
          segments={points.map((point, index) => ({
            ...point,
            color: palette[index % palette.length],
          }))}
          label={widget.title}
        />
      );
    }
    if (widget.type === "funnel") {
      return <FunnelVisual segments={points} label={widget.title} />;
    }
    if (widget.type === "gauge") {
      return (
        <RadialGauge
          value={values[values.length - 1] ?? 0}
          label={widget.title}
        />
      );
    }
    if (widget.type === "table") {
      return <DataTable columns={["label", "value"]} rows={points} />;
    }
    return <AreaChart values={values} labels={labels} format={formatNumber} />;
  }

  if (data.kind === "breakdown") {
    const segments = segmentsFromResult(data).map((segment, index) => ({
      ...segment,
      color: segment.color ?? palette[index % palette.length],
    }));
    if (segments.length === 0) return <Unavailable />;
    const total = segments.reduce((sum, segment) => sum + segment.value, 0);

    if (widget.type === "bar") {
      return (
        <HorizontalBars
          rows={segments.map((segment) => ({
            label: segment.label,
            value: segment.value,
          }))}
          format={(value) => formatValue(value, configFormat)}
        />
      );
    }
    if (widget.type === "funnel") {
      return <FunnelVisual segments={segments} label={widget.title} />;
    }
    if (widget.type === "gauge") {
      return (
        <RadialGauge
          value={total > 0 ? ((segments[0]?.value ?? 0) / total) * 100 : 0}
          label={widget.title}
        />
      );
    }
    if (widget.type === "table" || widget.type === "text") {
      return (
        <DataTable
          columns={["label", "value"]}
          rows={segments.map((segment) => ({
            label: segment.label,
            value: segment.value,
          }))}
        />
      );
    }
    if (widget.type === "line") {
      const chartSegments: ChartSegment[] = segments.map((segment) => ({
        label: segment.label,
        value: segment.value,
        color: segment.color ?? "var(--primary)",
      }));
      return (
        <BarChart
          values={chartSegments.map((segment) => segment.value)}
          labels={chartSegments.map((segment) => segment.label)}
          format={(value) => formatValue(value, configFormat)}
        />
      );
    }
    return <DonutChart segments={segments} label={widget.title} />;
  }

  const columns = data.columns;
  const rows = data.rows;
  if (rows.length === 0) return <Unavailable />;
  if (widget.type === "numeric") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-1.5">
        <span className="text-3xl font-semibold tracking-[-0.03em] tabular-nums">
          {rows.length.toLocaleString()}
        </span>
      </div>
    );
  }
  if (widget.type === "funnel") {
    const valueKey = columns.find(
      (column) => typeof rows[0][column] === "number",
    );
    const labelKey = columns[0];
    return (
      <FunnelVisual
        segments={rows.map((row) => ({
          label: labelKey
            ? String(row[labelKey] ?? "—")
            : t("widget.stageFallback"),
          value: valueKey ? Number(row[valueKey] ?? 0) : 1,
        }))}
        label={widget.title}
      />
    );
  }
  return <DataTable columns={columns} rows={rows} />;
}

/** Renders one configured report widget from a result or a loaded source. */
export function WidgetView({
  widget,
  data,
  loading = false,
  unavailable = false,
  source,
}: WidgetViewProps) {
  const t = useTranslations("reports");
  const definition = widgetDefinition(widget.key);
  const theme = THEME_OPTIONS.find((option) => option.name === widget.theme);
  const customColor = safeColor(widget.config.customColor);
  const accent = theme
    ? theme.name === "custom"
      ? customColor
      : theme.color
    : null;
  const resolved =
    data ?? (source ? computeWidgetData(widget.key, source) : undefined);
  const isSample = widget.config.sample === true;

  return (
    <section
      className={cn(
        "flex h-full min-h-48 flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs",
        accent && "border-t-2",
      )}
      style={accent ? { borderTopColor: accent } : undefined}
      aria-label={widget.title || definition?.label || t("common.reportWidget")}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium">
            {widget.title || definition?.label || t("common.widget")}
          </h3>
          {definition ? (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {definition.description}
            </p>
          ) : null}
        </div>
        {isSample ? (
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            {t("common.sampleData")}
          </span>
        ) : null}
      </header>

      {loading ? (
        <div className="flex flex-1 flex-col gap-3" aria-busy="true">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : unavailable || !resolved ? (
        <Unavailable
          description={
            definition && !definition.available
              ? t("widget.ghlNoSource")
              : undefined
          }
        />
      ) : widget.type === "image" ? (
        safeImageSrc(widget.config.src) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeImageSrc(widget.config.src) ?? ""}
            loading="lazy"
            decoding="async"
            alt={
              typeof widget.config.alt === "string"
                ? widget.config.alt
                : widget.title
            }
            className="max-h-48 w-full rounded-lg object-contain"
          />
        ) : (
          <Unavailable description={t("widget.addImageUrl")} />
        )
      ) : widget.type === "text" ? (
        <p className="flex-1 text-sm whitespace-pre-wrap text-muted-foreground">
          {typeof widget.config.text === "string" &&
          widget.config.text.trim() !== ""
            ? widget.config.text
            : (definition?.description ?? "")}
        </p>
      ) : (
        <ResultBody data={resolved} widget={widget} />
      )}
    </section>
  );
}
