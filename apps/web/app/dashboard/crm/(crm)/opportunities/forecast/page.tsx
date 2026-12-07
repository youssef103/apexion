import { getTranslations } from "next-intl/server";
import { ForecastTab } from "@/features/crm/opportunities";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("forecastSystemcraft") };
}

export default async function OpportunitiesForecastPage() {
  await requireFeature("pipeline");
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listPipelines.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.getSettings.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.getForecast.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.getForecast.queryOptions({
            input: { pipelineId: undefined },
          }),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <ForecastTab />
    </PrefetchBoundary>
  );
}
