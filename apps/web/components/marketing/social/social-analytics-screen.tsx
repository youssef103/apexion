"use client";

import { useQuery } from "@tanstack/react-query";
import type { MarketingSocialPost } from "@systemcraft/shared";
import {
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { BarChart3Icon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { client, orpc } from "@/lib/orpc/client";
import {
  ErrorNote,
  PlatformIcon,
  usePlatformLabel,
  unwrap,
  useFormatDateTime,
} from "./social-shared";

const RANGES = [7, 30, 90] as const;

function Stat({ label, value }: { label: string; value: number }) {
  const format = useFormatter();
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{format.number(value)}</p>
    </Card>
  );
}

export function SocialAnalyticsScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const format = useFormatter();
  const formatDate = useFormatDateTime();
  const [range, setRange] = useState<number>(30);

  const overview = useQuery(
    orpc.marketing.socialPlanner.analytics.overview.queryOptions({
      input: { rangeDays: range },
    }),
  );
  const posts = useQuery({
    queryKey: [...orpc.marketing.socialPlanner.key(), "analytics-posts"],
    queryFn: async () => {
      const items: MarketingSocialPost[] = [];
      for (let page = 1; page <= 10; page++) {
        const result = await unwrap(
          client.marketing.socialPlanner.posts.list({
            page,
            pageSize: 100,
            status: "published",
          }),
        );
        items.push(...result.items);
        if (page * 100 >= result.total) break;
      }
      return items;
    },
  });
  const postById = new Map((posts.data ?? []).map((post) => [post.id, post]));

  const data = overview.data;
  const maxImpressions = Math.max(1, ...(data?.byPlatform.map((p) => p.impressions) ?? [1]));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">{ts("analytics.intro")}</p>
        <Select
          value={String(range)}
          items={RANGES.map((days) => ({ value: String(days), label: ts("analytics.lastDays", { days }) }))}
          onValueChange={(value) => value && setRange(Number(value))}
        >
          <SelectTrigger className="w-44" aria-label={ts("analytics.range")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGES.map((days) => (
              <SelectItem key={days} value={String(days)}>
                {ts("analytics.lastDays", { days })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {overview.isError ? (
        <div className="flex flex-col items-start gap-2">
          <ErrorNote message={t("common.somethingWrong")} />
          <Button size="sm" variant="outline" onClick={() => void overview.refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : overview.isPending || !data ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </p>
      ) : data.totals.posts === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BarChart3Icon />
            </EmptyMedia>
            <EmptyTitle>{ts("analytics.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{ts("analytics.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label={ts("analytics.posts")} value={data.totals.posts} />
            <Stat label={ts("analytics.published")} value={data.totals.published} />
            <Stat label={ts("analytics.failed")} value={data.totals.failed} />
            <Stat label={t("common.impressions")} value={data.totals.impressions} />
            <Stat label={t("common.clicks")} value={data.totals.clicks} />
            <Stat label={ts("analytics.engagements")} value={data.totals.engagements} />
          </div>

          <section className="flex flex-col gap-2" aria-label={ts("analytics.byPlatform")}>
            <h2 className="text-base font-semibold">{ts("analytics.byPlatform")}</h2>
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-start">{ts("bulk.platform")}</th>
                    <th className="px-3 py-2 text-end">{ts("analytics.published")}</th>
                    <th className="px-3 py-2 text-start">{t("common.impressions")}</th>
                    <th className="px-3 py-2 text-end">{t("common.clicks")}</th>
                    <th className="px-3 py-2 text-end">{ts("analytics.engagements")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byPlatform.map((row) => (
                    <tr key={row.platform} className="border-b last:border-b-0">
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">
                          <PlatformIcon platform={row.platform} /> {platformLabel(row.platform)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{row.published}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-32 rounded bg-muted" aria-hidden>
                            <div
                              className="h-2 rounded bg-primary"
                              style={{ width: `${(row.impressions / maxImpressions) * 100}%` }}
                            />
                          </div>
                          <span className="tabular-nums">{format.number(row.impressions)}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{row.clicks}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{row.engagements}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>

          <section className="flex flex-col gap-2" aria-label={ts("analytics.byPost")}>
            <h2 className="text-base font-semibold">{ts("analytics.byPost")}</h2>
            {data.metrics.length === 0 ? (
              <p className="text-sm text-muted-foreground">{ts("analytics.noMetrics")}</p>
            ) : (
              <Card className="overflow-x-auto p-0">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-start">{t("common.content")}</th>
                      <th className="px-3 py-2 text-end">{t("common.impressions")}</th>
                      <th className="px-3 py-2 text-end">{t("common.clicks")}</th>
                      <th className="px-3 py-2 text-end">{ts("analytics.likes")}</th>
                      <th className="px-3 py-2 text-end">{ts("analytics.comments")}</th>
                      <th className="px-3 py-2 text-end">{ts("analytics.shares")}</th>
                      <th className="px-3 py-2 text-start">{ts("analytics.updated")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.metrics.map((metric) => (
                      <tr key={metric.id} className="border-b last:border-b-0">
                        <td className="max-w-xs truncate px-3 py-2">
                          {postById.get(metric.postId)?.content ?? metric.postId}
                        </td>
                        <td className="px-3 py-2 text-end tabular-nums">{metric.impressions}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{metric.clicks}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{metric.likes}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{metric.comments}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{metric.shares}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                          {formatDate(metric.fetchedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
