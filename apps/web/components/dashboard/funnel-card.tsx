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
import { useMemo, useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { StackedBar } from "./dashboard-charts";
import type { ChartSegment } from "./dashboard-charts";

type StageRow = {
  id: string;
  name: string;
  count: number;
  amount: number;
};

function currency(amount: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function FunnelCard() {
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
  const items = opportunities.opportunities;

  const rows = useMemo<StageRow[]>(() => {
    const stages = pipeline?.stages ?? [];
    const filtered = items.filter(
      (item) =>
        !pipelineId ||
        item.stageId === stages.find((s) => s.name === item.stageName)?.id ||
        stages.some((s) => s.name === item.stageName),
    );
    if (stages.length === 0) {
      const counts = new Map<string, StageRow>();
      for (const item of items) {
        const previous = counts.get(item.stageName) ?? {
          id: item.stageId,
          name: item.stageName,
          count: 0,
          amount: 0,
        };
        counts.set(item.stageName, {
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
        const inStage = filtered.filter(
          (item) => item.stageName === stage.name,
        );
        return {
          id: stage.id,
          name: stage.name,
          count: inStage.length,
          amount: inStage.reduce((sum, item) => sum + (item.amount ?? 0), 0),
        };
      });
  }, [items, pipeline?.stages, pipelineId]);

  const status = useMemo<ChartSegment[]>(
    () => [
      {
        label: "Open",
        value: items.filter((item) => item.status === "open").length,
        color: "var(--primary)",
      },
      {
        label: "Won",
        value: items.filter((item) => item.status === "won").length,
        color: "var(--series-1)",
      },
      {
        label: "Abandoned",
        value: items.filter((item) => item.status === "abandon").length,
        color: "var(--muted-foreground)",
      },
    ],
    [items],
  );
  const max = Math.max(1, ...rows.map((row) => row.amount));

  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle className="text-[15px] leading-snug font-medium tracking-[-0.01em]">
          Pipeline funnel
        </CardTitle>
        <CardDescription className="text-xs">
          Value by stage, in pipeline order
        </CardDescription>
        <CardAction>
          <Select
            value={pipelineId}
            onValueChange={(value) => setPipelineId(value ?? "")}
          >
            <SelectTrigger
              aria-label="Funnel pipeline"
              className="h-8 w-40 text-xs"
            >
              <SelectValue>
                {(value: unknown) =>
                  pipelines.pipelines.find((item) => item.id === value)?.name ??
                  "Select pipeline"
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
                  No pipelines
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 py-8 text-center text-sm text-muted-foreground">
            No stages yet.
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
                    {currency(row.amount)}
                    <span className="px-1.5 text-muted-foreground/60">·</span>
                    {row.count} {row.count === 1 ? "deal" : "deals"}
                  </span>
                </div>
                {row.amount > 0 ? (
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={`${row.name}: ${currency(row.amount)} across ${row.count} ${row.count === 1 ? "deal" : "deals"}`}
                  >
                    <div
                      className="h-full rounded-full bg-linear-to-r from-brand/60 to-brand"
                      style={{ width: `${(row.amount / max) * 100}%` }}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-border/70 pt-5">
          <StackedBar segments={status} label="Status mix" />
        </div>
      </CardContent>
    </Card>
  );
}
