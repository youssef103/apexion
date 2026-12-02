"use client";

import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import {
  ReportsOverview,
  type ReportSort,
} from "@/components/reports/reports-overview";
import { orpc } from "@/lib/orpc/client";
import { reportsNewRoute } from "@/lib/routes";

function EmptyState() {
  const t = useTranslations("reports");
  const router = useRouter();

  return (
    <section className="flex flex-col items-center rounded-2xl border bg-card px-6 py-16 text-center">
      <h2 className="font-display text-2xl tracking-[-0.03em] text-balance">
        {t("screen.emptyTitle")}
      </h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        {t("screen.emptyDescription")}
      </p>
      <Button className="mt-6" onClick={() => router.push(reportsNewRoute())}>
        {t("screen.emptyCta")}
      </Button>
    </section>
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
