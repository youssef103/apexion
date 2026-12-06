"use client";

import { Button } from "@systemcraft/design-system/components";
import { TableIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import {
  fillSeries,
  formatDay,
  labelStride,
  niceScale,
  peakDay,
  percent,
  type DayPoint,
} from "../sites-analytics-logic";
import { sitesPressClass } from "../sites-ui";

/**
 * Daily views (bars) and opt-ins (narrow bars) with a gridded axis. The plot
 * is one keyboard stop: arrow keys move through days and a live readout
 * announces each. A real table with the same numbers is one click away.
 */
export function AnalyticsChart({
  series,
  days,
  now,
}: {
  series: DayPoint[];
  days: number;
  /** Query timestamp, so the calendar fill stays pure during render. */
  now: number;
}) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const tableId = useId();
  const points = useMemo(
    () => fillSeries(series, days, now),
    [series, days, now],
  );
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const max = Math.max(1, ...points.map((p) => Math.max(p.views, p.optIns)));
  const scale = niceScale(max);
  const stride = labelStride(points.length);
  const peak = peakDay(points);
  const number = new Intl.NumberFormat(locale);
  const totalViews = points.reduce((sum, p) => sum + p.views, 0);
  const totalOptIns = points.reduce((sum, p) => sum + p.optIns, 0);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = points.length - 1;
    const key = event.key;
    if (!["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(key)) {
      return;
    }
    event.preventDefault();
    setActive((current) => {
      if (key === "Escape") return null;
      if (key === "Home") return 0;
      if (key === "End") return last;
      const delta = key === "ArrowRight" ? 1 : -1;
      return Math.min(
        last,
        Math.max(0, (current ?? (delta > 0 ? -1 : last + 1)) + delta),
      );
    });
  };

  const activePoint = active === null ? null : points[active];
  const readout = activePoint
    ? t("analytics.dayReadout", {
        day: formatDay(activePoint.day, locale),
        views: number.format(activePoint.views),
        optIns: number.format(activePoint.optIns),
      })
    : peak
      ? t("analytics.chartHint", {
          day: formatDay(peak.day, locale),
          views: number.format(peak.views),
        })
      : "";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul
          className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
          aria-label={t("analytics.legend")}
        >
          <li className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-[2px] bg-primary/70"
              aria-hidden="true"
            />
            {t("analytics.pageViews")}
          </li>
          <li className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-[2px] bg-brand"
              aria-hidden="true"
            />
            {t("analytics.optIns")}
          </li>
        </ul>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((value) => !value)}
        >
          <TableIcon className="size-4" aria-hidden="true" />{" "}
          {showTable ? t("analytics.hideTable") : t("analytics.showTable")}
        </Button>
      </div>

      {/* Time runs left to right in every locale; labels stay localized. */}
      <div className="flex gap-2" dir="ltr">
        <div
          className="relative h-44 w-9 shrink-0 text-[10px] text-muted-foreground tabular-nums"
          aria-hidden="true"
        >
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute end-0 -translate-y-1/2"
              style={{ bottom: `${percent(tick, scale.max) * 100}%` }}
            >
              {number.format(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group"
            tabIndex={0}
            aria-label={t("analytics.chartLabel", {
              views: number.format(totalViews),
              optIns: number.format(totalOptIns),
              days: points.length,
            })}
            aria-describedby={`${tableId}-readout`}
            onKeyDown={move}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
            className={cn(
              sitesPressClass,
              "relative flex h-44 items-end gap-px rounded-md",
            )}
          >
            {scale.ticks.map((tick) => (
              <span
                key={tick}
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground/10"
                style={{ bottom: `${percent(tick, scale.max) * 100}%` }}
                aria-hidden="true"
              />
            ))}
            {points.map((point, index) => (
              <div
                key={point.day}
                onPointerEnter={() => setActive(index)}
                className={cn(
                  "relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t-[2px]",
                  active === index && "bg-muted",
                )}
                aria-hidden="true"
              >
                <div
                  className="w-full rounded-t-[2px] bg-primary/70"
                  style={{
                    height: `${point.views > 0 ? Math.max(1.5, percent(point.views, scale.max) * 100) : 0}%`,
                  }}
                />
                {point.optIns > 0 ? (
                  <div
                    className="absolute bottom-0 w-1/2 rounded-t-[2px] bg-brand"
                    style={{
                      height: `${Math.max(1.5, percent(point.optIns, scale.max) * 100)}%`,
                    }}
                  />
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-px" aria-hidden="true">
            {points.map((point, index) => (
              <div key={point.day} className="relative h-4 min-w-0 flex-1">
                {index % stride === 0 ? (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 text-[10px] whitespace-nowrap text-muted-foreground">
                    {formatDay(point.day, locale)}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>

      <p
        id={`${tableId}-readout`}
        className="min-h-4 text-xs text-muted-foreground"
        aria-live="polite"
      >
        {readout}
      </p>

      {showTable ? (
        <div
          id={tableId}
          role="region"
          tabIndex={0}
          aria-label={t("analytics.dataTable")}
          className="max-h-72 overflow-auto rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <table className="w-full text-sm">
            <caption className="sr-only">{t("analytics.dataTable")}</caption>
            <thead className="sticky top-0 bg-background text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-3 py-2 text-start font-medium">
                  {t("analytics.date")}
                </th>
                <th scope="col" className="px-3 py-2 text-end font-medium">
                  {t("analytics.pageViews")}
                </th>
                <th scope="col" className="px-3 py-2 text-end font-medium">
                  {t("analytics.optIns")}
                </th>
                <th scope="col" className="px-3 py-2 text-end font-medium">
                  {t("analytics.conversion")}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.day} className="border-b last:border-0">
                  <th
                    scope="row"
                    className="px-3 py-1.5 text-start font-normal"
                  >
                    {formatDay(point.day, locale)}
                  </th>
                  <td className="px-3 py-1.5 text-end tabular-nums">
                    {number.format(point.views)}
                  </td>
                  <td className="px-3 py-1.5 text-end tabular-nums">
                    {number.format(point.optIns)}
                  </td>
                  <td className="px-3 py-1.5 text-end text-muted-foreground tabular-nums">
                    {point.views > 0
                      ? new Intl.NumberFormat(locale, {
                          style: "percent",
                          maximumFractionDigits: 1,
                        }).format(percent(point.optIns, point.views))
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
