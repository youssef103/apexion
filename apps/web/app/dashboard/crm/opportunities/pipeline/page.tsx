import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import PipelinesTab from "@/components/crm/opportunities/pipelines-tab";
import { orpcServer } from "@/lib/orpc/server";
import { requireFeature } from "@/lib/features/require-feature";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("pipelinesSystemcraft") };
}

export default async function OpportunitiesPipelinesPage() {
  await requireFeature("pipeline");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listPipelinePermissions.queryOptions(),
    ),
  ]);
  const keys = [
    orpcServer.crm.listPipelines.key(),
    orpcServer.crm.getSettings.key(),
    orpcServer.crm.listPipelinePermissions.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <PipelinesTab />
    </HydrationBoundary>
  );
}
