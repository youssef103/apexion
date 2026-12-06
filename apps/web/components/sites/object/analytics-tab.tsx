"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Card, Skeleton } from "@systemcraft/design-system/components";
import { useFormatter, useTranslations } from "next-intl";
import type { SiteKind } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";

export function AnalyticsTab({
  entity,
  itemId,
}: {
  entity: SiteKind;
  itemId: string;
}) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const { data, isPending, error, refetch } = useQuery(
    orpc.sites.analytics.queryOptions({
      input: { entity, itemId, days: "14" },
    }),
  );
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3" role="alert">
        <p className="text-sm text-destructive">{error.message}</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          {t("common.tryAgain")}
        </Button>
      </div>
    );
  }
  if (isPending || !data) {
    return (
      <Card className="p-5" aria-busy="true">
        <div className="grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-[4.5rem] w-full" />
          ))}
        </div>
      </Card>
    );
  }
  return (
    <Card className="p-5">
      <p className="mb-3 text-xs text-muted-foreground">{t("analytics.lastDays", { days: 14 })}</p>
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          [t("analytics.pageViews"), format.number(data.pageViews)],
          [t("analytics.optIns"), format.number(data.optIns)],
          [t("analytics.sales"), format.number(data.sales)],
          [t("analytics.conversion"), format.number(data.optInRate, { style: "percent", maximumFractionDigits: 0 })],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      {data.pageViews === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("analytics.noPageViews")}</p>
      ) : null}
    </Card>
  );
}
