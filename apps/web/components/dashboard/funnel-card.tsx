"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { dashboardOpportunityStatusSegments } from "@/lib/dashboard/opportunities";
import { orpc } from "@/lib/orpc/client";
import { StackedBar } from "./dashboard-charts";

type StageRow = {
  id: string;
  name: string;
  count: number;
  amount: number;
};

export function FunnelCard() {
  const t = useTranslations("dashboard.overview");
  const locale = useLocale();
  const currency = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  const { data: pipelines } = useSuspenseQuery(
    orpc.crm.listPipelines.queryOptions(),
  );
  const { data: opportunities } = useSuspenseQuery(
    orpc.crm.listOpportunities.queryOptions({
      input: { filters: { groups: [] }, page: 1, pageSize: 100 },
    }),
  );
  const [pipelineId, setPipelineId] = useState<string>(
    pipelines.pipelines[0]?.id ?? "",
  );
  const pipeline = pipelines.pipelines.find((p) => p.id === pipelineId);
  const items = useMemo(() => {
    if (!pipeline) return opportunities.opportunities;
    const stageIds = new Set(pipeline.stages.map((stage) => stage.id));
    return opportunities.opportunities.filter((item) =>
      stageIds.has(item.stageId),
    );
  }, [opportunities.opportunities, pipeline]);

  const rows = useMemo<StageRow[]>(() => {
    const stages = pipeline?.stages ?? [];
    if (stages.length === 0) {
      const counts = new Map<string, StageRow>();
      for (const item of items) {
        const previous = counts.get(item.stageId) ?? {
          id: item.stageId,
          name: item.stageName,
          count: 0,
          amount: 0,
        };
        counts.set(item.stageId, {
          ...previous,
          count: previous.count + 1,
          amount: previous.amount + (item.amount ?? 0),
        });
      }
      return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name));
    }
    return stages
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((stage) => {
        const inStage = items.filter((item) => item.stageId === stage.id);
        return {
          id: stage.id,
          name: stage.name,
          count: inStage.length,
          amount: inStage.reduce((sum, item) => sum + (item.amount ?? 0), 0),
        };
      });
  }, [items, pipeline?.stages]);

  const status = useMemo(
    () => dashboardOpportunityStatusSegments(items, t),
    [items, t],
  );
  const max = Math.max(1, ...rows.map((row) => row.amount));

  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle className="text-[15px] leading-snug font-medium tracking-[-0.01em]">
          {t("funnelTitle")}
        </CardTitle>
        <CardDescription className="text-xs">
          {t("funnelDescription")}
        </CardDescription>
        <CardAction>
          <Select
            value={pipelineId}
            onValueChange={(value) => setPipelineId(value ?? "")}
          >
            <SelectTrigger
              aria-label={t("funnelSelectLabel")}
              className="h-8 w-40 text-xs"
            >
              <SelectValue>
                {(value: unknown) =>
                  pipelines.pipelines.find((item) => item.id === value)?.name ??
                  t("selectPipeline")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {pipelines.pipelines.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
              {pipelines.pipelines.length === 0 ? (
                <SelectItem value="" disabled>
                  {t("noPipelines")}
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 py-8 text-center text-sm text-muted-foreground">
            {t("noStages")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">
                    {row.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {currency.format(row.amount)}
                    <span className="px-1.5 text-muted-foreground/60">·</span>
                    {t("dealCount", { count: row.count })}
                  </span>
                </div>
                {row.amount > 0 ? (
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={t("dealAria", {
                      name: row.name,
                      amount: currency.format(row.amount),
                      count: row.count,
                    })}
                  >
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${(row.amount / max) * 100}%` }}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-border/70 pt-5">
          <StackedBar segments={status} label={t("statusMix")} />
        </div>
      </CardContent>
    </Card>
  );
}
