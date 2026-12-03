"use client";

import { cn } from "@/lib/utils";

export type ChartSegment = { label: string; value: number; color: string };

const share = (value: number, total: number) =>
  total > 0 ? (value / total) * 100 : 0;

function ChartEmpty({ label }: { label: string }) {
  return (
    <p className="flex h-28 items-center text-sm text-muted-foreground">
      {label}
    </p>
  );
}

function ChartLabels({ labels }: { labels: string[] }) {
  return (
    <div className="flex gap-2" aria-hidden="true">
      {labels.map((label, index) => (
        <span
          key={index}
          className="min-w-0 flex-1 truncate text-center text-xs text-muted-foreground"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  const width = 80;
  const height = 28;
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => {
    const x =
      values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - 6) - 3;
    return { x, y };
  });
  const line = points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x},${y}`)
    .join(" ");
  const area =
    points.length > 1 ? `${line} L${width},${height} L0,${height} Z` : "";
  const last = points[points.length - 1];

  return (
    <div className="relative h-7 w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="size-full"
        aria-hidden="true"
      >
        {area ? <path d={area} fill="var(--primary)" opacity="0.09" /> : null}
        {line ? (
          <path
            d={line}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {last ? (
        <span
          aria-hidden="true"
          className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
          style={{
            left: `${(last.x / width) * 100}%`,
            top: `${(last.y / height) * 100}%`,
          }}
        />
      ) : null}
    </div>
  );
}

export function DonutChart({
  segments,
  label,
  totalLabel = "total",
  emptyLabel = "Nothing in this range.",
  sizeClassName = "size-24",
  stackedLegend = false,
  centerValueClassName = "text-xl",
}: {
  segments: ChartSegment[];
  label: string;
  totalLabel?: string;
  emptyLabel?: string;
  sizeClassName?: string;
  stackedLegend?: boolean;
  centerValueClassName?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const gap = total > 0 ? 2 : 0;
  let offset = 0;

  if (total === 0) return <ChartEmpty label={emptyLabel} />;

  return (
    <div
      className={cn(
        "flex items-center gap-5",
        stackedLegend && "flex-col gap-6",
      )}
    >
      <div className={cn("relative shrink-0", sizeClassName)}>
        <svg
          viewBox="0 0 80 80"
          className="size-full -rotate-90"
          role="img"
          aria-label={`${label}: ${total} ${totalLabel}`}
        >
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth="9"
          />
          {total > 0
            ? segments.map((segment) => {
                const length = (segment.value / total) * circumference;
                const circle = (
                  <circle
                    key={segment.label}
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="9"
                    strokeDasharray={`${Math.max(0, length - gap)} ${circumference - length + gap}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += length;
                return circle;
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={cn(
              "font-semibold tracking-[-0.03em] tabular-nums",
              centerValueClassName,
            )}
          >
            {total}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {totalLabel}
          </span>
        </div>
      </div>
      <ul
        className={cn(
          "min-w-0 flex-1",
          stackedLegend
            ? "grid w-full grid-cols-2 gap-x-6 gap-y-3"
            : "space-y-2.5",
        )}
      >
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-xs">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: segment.color }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {segment.label}
            </span>
            <span className="font-medium tabular-nums">{segment.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarChart({
  values,
  labels,
  format,
  emptyLabel = "Nothing in this range.",
  heightClassName = "h-28",
}: {
  values: number[];
  labels: string[];
  format: (value: number) => string;
  emptyLabel?: string;
  heightClassName?: string;
}) {
  if (values.every((value) => value === 0)) {
    return <ChartEmpty label={emptyLabel} />;
  }
  const max = Math.max(1, ...values);
  const peak = Math.max(0, ...values);
  const summary = values
    .map((value, index) => `${labels[index]}: ${format(value)}`)
    .join(", ");

  return (
    <div className="flex flex-col gap-2.5">
      <div
        className={cn(
          "relative flex items-end gap-2 border-b border-border/70 pb-1",
          heightClassName,
        )}
        role="img"
        aria-label={summary}
      >
        {[0.25, 0.5, 0.75].map((fraction) => (
          <span
            key={fraction}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/40"
            style={{ bottom: `${fraction * 100}%` }}
          />
        ))}
        {values.map((value, index) => (
          <div
            key={index}
            className="relative flex h-full min-w-0 flex-1 justify-center"
          >
            <div
              className={cn(
                "w-full max-w-10 rounded-t-md transition-[opacity,background-color] duration-150 ease-out-expo motion-reduce:transition-none fine-hover:opacity-80",
                value === peak && peak > 0 ? "bg-primary" : "bg-primary/65",
              )}
              style={{ height: `${Math.max(2, (value / max) * 100)}%` }}
              title={`${labels[index]}: ${format(value)}`}
            />
          </div>
        ))}
      </div>
      <ChartLabels labels={labels} />
    </div>
  );
}

export function AreaChart({
  values,
  labels,
  format,
  emptyLabel = "Nothing in this range.",
}: {
  values: number[];
  labels: string[];
  format: (value: number) => string;
  emptyLabel?: string;
}) {
  if (values.every((value) => value === 0)) {
    return <ChartEmpty label={emptyLabel} />;
  }
  const width = 300;
  const height = 96;
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => {
    const x =
      values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - 12) - 6;
    return { x, y };
  });
  const line = points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x},${y}`)
    .join(" ");
  const area =
    points.length > 1 ? `${line} L${width},${height} L0,${height} Z` : "";
  const summary = values
    .map((value, index) => `${labels[index]}: ${format(value)}`)
    .join(", ");
  const last = points[points.length - 1];

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative h-28 w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="size-full"
          role="img"
          aria-label={summary}
        >
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line
              key={fraction}
              x1="0"
              x2={width}
              y1={height * fraction}
              y2={height * fraction}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          ))}
          <line
            x1="0"
            x2={width}
            y1={height}
            y2={height}
            stroke="var(--border)"
            strokeWidth="1"
          />
          {area ? <path d={area} fill="var(--primary)" opacity="0.1" /> : null}
          {line ? (
            <path
              d={line}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        {last ? (
          <span
            aria-hidden="true"
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
            style={{
              left: `${(last.x / width) * 100}%`,
              top: `${(last.y / height) * 100}%`,
            }}
          />
        ) : null}
      </div>
      <ChartLabels labels={labels} />
    </div>
  );
}

export function RadialGauge({
  value,
  label,
}: {
  value: number;
  label: string;
}) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <div className="relative size-24 shrink-0">
      <svg
        viewBox="0 0 96 96"
        className="size-full -rotate-90"
        role="img"
        aria-label={`${label}: ${value}%`}
      >
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--muted)"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xl font-semibold tracking-[-0.03em] tabular-nums">
        {value}%
      </span>
    </div>
  );
}

export function StackedBar({
  segments,
  label,
  showLegend = true,
}: {
  segments: ChartSegment[];
  label: string;
  showLegend?: boolean;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex h-3 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${label}: ${segments
          .map((segment) => `${segment.label} ${segment.value}`)
          .join(", ")}`}
      >
        {segments.map((segment, index) => (
          <span
            key={segment.label}
            className={cn(
              index === 0 && "rounded-l-full",
              index === segments.length - 1 && "rounded-r-full",
            )}
            style={{
              width: `${share(segment.value, total)}%`,
              backgroundColor: segment.color,
            }}
          />
        ))}
      </div>
      {showLegend ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {segments.map((segment) => (
            <li
              key={segment.label}
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: segment.color }}
                aria-hidden="true"
              />
              {segment.label}
              <span className="font-medium text-foreground tabular-nums">
                {segment.value}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function HorizontalBars({
  rows,
  format,
  emptyLabel = "Nothing in this range.",
}: {
  rows: { id?: string; label: string; value: number }[];
  format: (value: number) => string;
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0 || rows.every((row) => row.value === 0)) {
    return <ChartEmpty label={emptyLabel} />;
  }

  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((row) => (
        <li
          key={row.id ?? row.label}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5"
        >
          <span className="truncate text-sm">{row.label}</span>
          <span className="text-sm font-medium tabular-nums">
            {format(row.value)}
          </span>
          <div className="col-span-2 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${(row.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
