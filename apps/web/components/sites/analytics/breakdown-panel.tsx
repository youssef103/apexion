"use client";

import { useLocale, useTranslations } from "next-intl";
import { percent, sumCounts, type CountRow } from "../sites-analytics-logic";

/** A top-N list with each row's share of the listed total drawn as a bar. */
export function BreakdownPanel({
  title,
  rows,
  limit = 5,
}: {
  title: string;
  rows: CountRow[];
  limit?: number;
}) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const total = sumCounts(rows);
  const number = new Intl.NumberFormat(locale);
  const share = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  return (
    <section className="rounded-md border p-3" aria-label={title}>
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("analytics.noData")}
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {rows.slice(0, limit).map((row) => (
            <li key={row.label} className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {number.format(row.count)}
                  <span className="ms-1.5 opacity-70">
                    {share.format(percent(row.count, total))}
                  </span>
                </span>
              </div>
              <div
                className="mt-1 h-1 overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-primary/60"
                  style={{ width: `${percent(row.count, total) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
