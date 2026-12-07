"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { WorkflowsSubnav } from "./workflows-subnav";

function MetricCard({
  title,
  value,
  info,
}: {
  title: string;
  value: number;
  info?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {title}
        {info ? <InfoIcon className="size-3" /> : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

function LineChart({ points }: { points: number[] }) {
  const t = useTranslations("workflows");
  const max = Math.max(1, ...points);
  const width = 560;
  const height = 160;
  const coords = points.map((value, index) => {
    const x =
      points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
    const y = height - (value / max) * (height - 20) - 10;
    return `${x},${y}`;
  });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-40 w-full"
      role="img"
      aria-label={t("overview.weeklyEnrollments")}
    >
      {[0.25, 0.5, 0.75].map((fraction) => (
        <line
          key={fraction}
          x1={0}
          y1={height * fraction}
          x2={width}
          y2={height * fraction}
          stroke="var(--border)"
          strokeWidth={1}
        />
      ))}
      <polyline
        points={coords.join(" ")}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map((value, index) => {
        const x =
          points.length === 1
            ? width / 2
            : (index / (points.length - 1)) * width;
        const y = height - (value / max) * (height - 20) - 10;
        return <circle key={index} cx={x} cy={y} r={3} fill="var(--primary)" />;
      })}
    </svg>
  );
}

export function WorkflowsOverviewScreen() {
  const t = useTranslations("workflows");
  const { data } = useSuspenseQuery(orpc.workflows.overview.queryOptions());
  const [filterType, setFilterType] = useState(t("overview.allTriggers"));
  const [filterValue, setFilterValue] = useState(t("list.allWorkflows"));

  return (
    <>
      <WorkflowsSubnav />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
        <div>
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("overview.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("overview.description")}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            title={t("overview.totalWorkflows")}
            value={data.totalWorkflows}
          />
          <MetricCard
            title={t("overview.publishedWorkflows")}
            value={data.publishedWorkflows}
          />
          <MetricCard
            title={t("overview.totalEnrollments")}
            value={data.totalEnrollments}
            info
          />
        </div>

        <Card className="p-5">
          <h2 className="text-sm font-medium">
            {t("overview.enrollmentsChart")}
          </h2>
          <div className="mt-4">
            <LineChart
              points={data.weeklyEnrollments.map((item) => item.count)}
            />
            <div className="mt-2 flex justify-between text-[10px] text-muted-foreground">
              {data.weeklyEnrollments.map((item) => (
                <span key={item.week}>{item.week}</span>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-medium">{t("overview.errorsTitle")}</h2>
          {data.errorCount === 0 ? (
            <div className="mt-3 rounded-lg border bg-muted/30 p-4">
              <p className="text-sm font-medium">{t("overview.noErrors")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("overview.allSmooth")}
              </p>
            </div>
          ) : (
            <Badge variant="destructive" className="mt-3">
              {t("overview.failedSteps", { count: data.errorCount })}
            </Badge>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-medium">{t("overview.filterTitle")}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FieldLabel htmlFor="workflow-filter-type">
                {t("overview.filterType")}
              </FieldLabel>
              <Select
                value={filterType}
                onValueChange={(value) => setFilterType(value ?? filterType)}
              >
                <SelectTrigger id="workflow-filter-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={t("overview.allTriggers")}>
                    {t("overview.allTriggers")}
                  </SelectItem>
                  <SelectItem value={t("overview.contactTag")}>
                    {t("overview.contactTag")}
                  </SelectItem>
                  <SelectItem value={t("overview.formSubmitted")}>
                    {t("overview.formSubmitted")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-filter-value">
                {t("overview.filterValue")}
              </FieldLabel>
              <Select
                value={filterValue}
                onValueChange={(value) => setFilterValue(value ?? filterValue)}
              >
                <SelectTrigger id="workflow-filter-value">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={t("list.allWorkflows")}>
                    {t("list.allWorkflows")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("overview.from")}</FieldLabel>
              <Button
                variant="outline"
                aria-label={t("overview.selectFromDate")}
                className="justify-start font-normal text-muted-foreground"
              >
                {t("overview.selectDate")}
              </Button>
            </Field>
            <Field>
              <FieldLabel>{t("overview.to")}</FieldLabel>
              <Button
                variant="outline"
                aria-label={t("overview.selectToDate")}
                className="justify-start font-normal text-muted-foreground"
              >
                {t("overview.selectDate")}
              </Button>
            </Field>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <MetricCard
              title={t("overview.attemptedEnrollments")}
              value={data.attemptedEnrollments}
            />
            <MetricCard
              title={t("overview.matchedEnrollments")}
              value={data.matchedEnrollments}
            />
            <MetricCard
              title={t("overview.unmatchedEnrollments")}
              value={data.unmatchedEnrollments}
            />
          </div>
        </Card>
      </div>
    </>
  );
}
