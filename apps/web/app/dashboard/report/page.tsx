import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { DashboardPrintButton } from "@/components/dashboard/dashboard-print-button";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-content";
import { serverClient } from "@/lib/orpc/server";

export const metadata: Metadata = {
  title: "Dashboard report · systemcraft",
};

export default async function DashboardReportPage({
  searchParams,
}: PageProps<"/dashboard/report">) {
  const { snapshot, print } = await searchParams;
  if (typeof snapshot !== "string") notFound();
  const report = await serverClient.dashboard.getReport({ token: snapshot });
  if (!report) notFound();
  const t = await getTranslations("dashboard.overview");
  const locale = await getLocale();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const start = new Date(
    Date.parse(report.asOf) - (Number(report.range) - 1) * 86_400_000,
  );
  const widgets = report.layout.widgets
    .filter((widget) => widget.visible)
    .toSorted((a, b) => a.order - b.order);
  return (
    <article
      className="mx-auto w-full max-w-7xl space-y-6 p-6 print:max-w-none print:p-0"
      data-dashboard-report
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("reportTitle")}</h1>
          <p className="text-sm text-muted-foreground">
            {date.formatRange(start, new Date(report.asOf))}
          </p>
        </div>
        <DashboardPrintButton
          autoPrint={print === "1"}
          label={t("downloadPdf")}
        />
      </header>
      {report.layout.note ? (
        <section className="space-y-1">
          <h2 className="font-medium">{t("stickyNote")}</h2>
          <RichTextContent html={report.layout.note} />
        </section>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 print:grid-cols-4">
        {widgets.map((widget) => {
          const section = report.sections.find(
            (entry) => entry.id === widget.id,
          );
          if (!section) return null;
          return (
            <section
              key={widget.id}
              style={
                { "--report-span": `span ${widget.span}` } as CSSProperties
              }
              className="break-inside-avoid rounded-lg border p-4 sm:[grid-column:var(--report-span)] print:[grid-column:var(--report-span)]"
            >
              <h2 className="font-semibold">{section.title}</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {section.rows.map(([label, value], index) => (
                  <div
                    key={`${label}-${index}`}
                    className="flex flex-wrap justify-between gap-x-3"
                  >
                    <dt>{label}</dt>
                    <dd className="font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </article>
  );
}
