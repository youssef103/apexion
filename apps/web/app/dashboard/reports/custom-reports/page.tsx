import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ReportsScreen } from "@/components/reports/reports-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.reports") };
}

export default async function CustomReportsPage() {
  await requireFeature("reportCustom");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.reports.list.queryOptions({
      input: { search: "", page: 1, pageSize: 10, sort: "createdAt" },
    }),
  );
  const key = orpcServer.reports.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <ReportsScreen />
    </HydrationBoundary>
  );
}
