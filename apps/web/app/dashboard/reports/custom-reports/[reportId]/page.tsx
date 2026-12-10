import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ReportBuilder } from "@/components/reports/report-builder";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.builder") };
}

export default async function ReportBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<{ created?: string | string[] }>;
}) {
  await requireFeature("reportCustom");
  const { reportId } = await params;
  const { created } = await searchParams;
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.reports.get.queryOptions({ input: { reportId } }),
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
      <ReportBuilder reportId={reportId} createdNew={created === "1"} />
    </HydrationBoundary>
  );
}
