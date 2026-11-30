import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { OpportunitiesTab } from "@/components/crm/opportunities/opportunities-tab";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("opportunitiesSystemcraft") };
}

export default async function OpportunitiesPage({
  searchParams,
}: PageProps<"/dashboard/crm/opportunities">) {
  const [params] = await Promise.all([
    searchParams,
    requireFeature("pipeline"),
  ]);
  const rawListId = params.smartlistId;
  const rawPipelineId = params.pipelineId;
  const initialListId = typeof rawListId === "string" ? rawListId : undefined;
  const initialPipelineId =
    typeof rawPipelineId === "string" ? rawPipelineId : undefined;

  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listOpportunitySmartLists.queryOptions(),
    ),
    queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listOpportunities.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listCompanies.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listContacts.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.listCustomFields.queryOptions()),
  ]);
  const keys = [
    orpcServer.crm.getSettings.key(),
    orpcServer.crm.listOpportunitySmartLists.key(),
    orpcServer.crm.listPipelines.key(),
    orpcServer.crm.listOpportunities.key(),
    orpcServer.crm.listCompanies.key(),
    orpcServer.crm.listContacts.key(),
    orpcServer.crm.listTags.key(),
    orpcServer.crm.listCustomFields.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <OpportunitiesTab
        initialListId={initialListId}
        initialPipelineId={initialPipelineId}
      />
    </HydrationBoundary>
  );
}
