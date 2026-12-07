import { getTranslations } from "next-intl/server";
import { PipelinesTab } from "@/features/crm/pipeline";
import { orpcServer } from "@/lib/orpc/server";
import { requireFeature } from "@/lib/features/require-feature";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("pipelinesSystemcraft") };
}

export default async function OpportunitiesPipelinesPage() {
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
      queryKey: orpcServer.crm.listPipelinePermissions.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listPipelinePermissions.queryOptions(),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <PipelinesTab />
    </PrefetchBoundary>
  );
}
