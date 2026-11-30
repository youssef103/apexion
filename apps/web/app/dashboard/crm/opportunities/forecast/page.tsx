import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import ForecastTab from "@/components/crm/opportunities/forecast-tab";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("forecastSystemcraft") };
}

export default async function OpportunitiesForecastPage() {
  await requireFeature("pipeline");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.getForecast.queryOptions({
        input: { pipelineId: undefined },
      }),
    ),
  ]);
  const keys = [
    orpcServer.crm.listPipelines.key(),
    orpcServer.crm.getSettings.key(),
    orpcServer.crm.getForecast.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <ForecastTab />
    </HydrationBoundary>
  );
}
