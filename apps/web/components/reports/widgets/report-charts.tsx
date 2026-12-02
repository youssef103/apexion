"use client";

import { useTranslations } from "next-intl";

import type { ReportDataSegment } from "@/lib/reports/types";

const funnelPalette = [
  "var(--primary)",
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
];

/** A simple SVG funnel built from stacked, narrowing bars. */
export function FunnelVisual({
  segments,
  label,
}: {
  segments: readonly ReportDataSegment[];
  label: string;
}) {
  const t = useTranslations("reports");
  const visible = [...segments].sort((a, b) => b.value - a.value).slice(0, 6);
  const max = Math.max(1, ...visible.map((segment) => segment.value));
  const first = visible[0]?.value ?? 0;

  if (visible.length === 0) {
    return (
      <p className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border/70 text-sm text-muted-foreground">
        {t("widget.noStages")}
      </p>
    );
  }

  return (
    <div
      className="flex flex-col items-center gap-1.5"
      role="img"
      aria-label={`${label}: ${visible
        .map((segment) => `${segment.label} ${segment.value}`)
        .join(", ")}`}
    >
      {visible.map((segment, index) => {
        const width = Math.max(2, (segment.value / max) * 100);
        const share = first > 0 ? Math.round((segment.value / first) * 100) : 0;
        return (
          <div
            key={`${segment.label}-${index}`}
            className="flex w-full flex-col gap-1.5"
          >
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate text-muted-foreground">
                {segment.label}
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-medium text-foreground">
                  {segment.value.toLocaleString()}
                </span>
                <span className="text-muted-foreground"> · {share}%</span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${width}%`,
                  backgroundColor:
                    segment.color ??
                    funnelPalette[index % funnelPalette.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function cellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return value.toLocaleString();
  return value;
}

/** A compact table for row-shaped report results. */
export function DataTable({
  columns,
  rows,
}: {
  columns: readonly string[];
  rows: readonly Record<string, string | number | null>[];
}) {
  const t = useTranslations("reports");
  if (rows.length === 0) {
    return (
      <p className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border/70 text-sm text-muted-foreground">
        {t("widget.noRows")}
      </p>
    );
  }

  const resolved = columns.length > 0 ? columns : Object.keys(rows[0]);

  return (
    <div className="max-h-64 overflow-auto rounded-lg border border-border/70">
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-muted/60 text-muted-foreground">
          <tr>
            {resolved.map((column) => (
              <th
                key={column}
                scope="col"
                className="border-b border-border/70 px-2.5 py-2 font-medium whitespace-nowrap"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-border/40 last:border-0">
              {resolved.map((column) => (
                <td
                  key={column}
                  className="max-w-48 truncate px-2.5 py-2 tabular-nums"
                  title={cellText(row[column])}
                >
                  {cellText(row[column])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
