"use client";

import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ChartNoAxesCombinedIcon,
  LightbulbIcon,
  Share2Icon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@systemcraft/design-system/components";
import {
  ReportsOverview,
  type ReportSort,
} from "@/components/reports/reports-overview";
import { orpc } from "@/lib/orpc/client";
import { reportsNewRoute, routes } from "@/lib/routes";

const getCards = (t: (key: string) => string) =>
  [
    {
      title: t("screen.card1Title"),
      description: t("screen.card1Description"),
      icon: ChartNoAxesCombinedIcon,
    },
    {
      title: t("screen.card2Title"),
      description: t("screen.card2Description"),
      icon: Share2Icon,
    },
    {
      title: t("screen.card3Title"),
      description: t("screen.card3Description"),
      icon: LightbulbIcon,
    },
  ] as const;

function EmptyState() {
  const t = useTranslations("reports");
  const CARDS = getCards(t);
  const router = useRouter();

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
        <div className="mb-5 grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
          <SparklesIcon className="size-6" />
        </div>
        <h2 className="max-w-2xl font-display text-2xl tracking-[-0.03em] text-balance">
          {t("screen.hero1")}
        </h2>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          {t("screen.hero2")}
        </p>
        <Button className="mt-6" onClick={() => router.push(reportsNewRoute())}>
          {t("screen.heroCta")}
        </Button>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {CARDS.map((card) => (
          <Card key={card.title} className="gap-2">
            <CardHeader>
              <card.icon className="size-5 text-primary" />
              <CardTitle className="text-base">{card.title}</CardTitle>
              <CardDescription>{card.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted/50 px-6 py-5">
        <div>
          <p className="font-medium">{t("screen.dashQuestion")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("screen.dashHint")}
          </p>
        </div>
        <Button
          variant="outline"
          render={<Link href={routes.dashboard} />}
          nativeButton={false}
        >
          {t("screen.dashCta")}
        </Button>
      </section>
    </div>
  );
}

export function ReportsScreen() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState<ReportSort>("createdAt");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");

  const { data } = useSuspenseQuery(
    orpc.reports.list.queryOptions({
      input: { search, page, pageSize, sort },
    }),
  );

  if (data.total === 0 && !search && page === 1) return <EmptyState />;

  return (
    <ReportsOverview
      data={data}
      search={search}
      onSearchChange={setSearch}
      page={page}
      onPageChange={setPage}
      pageSize={pageSize}
      onPageSizeChange={setPageSize}
      sort={sort}
      onSortChange={setSort}
      direction={direction}
      onDirectionChange={setDirection}
    />
  );
}
