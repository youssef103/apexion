"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import type { FunnelStepRow } from "../sites-analytics-logic";

/** Step-by-step reach and drop-off, derived from page-view paths. */
export function FunnelSteps({ rows }: { rows: FunnelStepRow[] }) {
  const t = useTranslations("sites");
  const headingId = useId();
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const share = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  return (
    <section className="rounded-md border p-3" aria-labelledby={headingId}>
      <h3 id={headingId} className="text-sm font-medium">
        {t("analytics.funnelTitle")}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {t("analytics.funnelNote")}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-96 text-sm">
          <caption className="sr-only">{t("analytics.funnelTitle")}</caption>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {t("analytics.funnelStep")}
              </th>
              <th scope="col" className="px-3 py-2 text-end font-medium">
                {t("analytics.pageViews")}
              </th>
              <th scope="col" className="px-3 py-2 text-end font-medium">
                {t("analytics.funnelReached")}
              </th>
              <th scope="col" className="py-2 ps-3 text-end font-medium">
                {t("analytics.funnelDropOff")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className="border-b last:border-0">
                <th scope="row" className="py-2 pe-3 text-start font-normal">
                  <span className="text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>{" "}
                  {row.name}
                  <div
                    className="mt-1 h-1 w-full max-w-48 overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-primary/60"
                      style={{ width: `${row.ofFirst * 100}%` }}
                    />
                  </div>
                </th>
                <td className="px-3 py-2 text-end tabular-nums">
                  {number.format(row.views)}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {share.format(row.ofFirst)}
                </td>
                <td className="py-2 ps-3 text-end text-muted-foreground tabular-nums">
                  {row.dropped === null
                    ? "—"
                    : `−${number.format(row.dropped)}`}
                  {row.ofPrevious !== null ? (
                    <span className="ms-1.5 opacity-70">
                      {share.format(1 - row.ofPrevious)}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
