import { getTranslations } from "next-intl/server";
import { OpportunitiesTab } from "@/features/crm/opportunities";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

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

  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.getSettings.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.listOpportunitySmartLists.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listOpportunitySmartLists.queryOptions(),
        ),
    },
    {
      queryKey: orpcServer.crm.listPipelines.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.listOpportunities.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listOpportunities.queryOptions({
            input: { filters: { groups: [] } },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listCompanies.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listCompanies.queryOptions({
            input: { filters: { groups: [] } },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listContacts.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listContacts.queryOptions({
            input: { filters: { groups: [] } },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listTags.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.listCustomFields.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listCustomFields.queryOptions(),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <OpportunitiesTab
        initialListId={initialListId}
        initialPipelineId={initialPipelineId}
      />
    </PrefetchBoundary>
  );
}
