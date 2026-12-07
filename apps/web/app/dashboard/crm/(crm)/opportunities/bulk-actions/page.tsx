import { getTranslations } from "next-intl/server";
import { BulkActionsTab } from "@/features/crm/opportunities";
import { orpcServer } from "@/lib/orpc/server";
import { requireFeature } from "@/lib/features/require-feature";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("bulkActionsSystemcraft") };
}

export default async function OpportunitiesBulkActionsPage() {
  await requireFeature("pipeline");
  const listInput = {
    page: 1,
    pageSize: 100,
    from: undefined,
    to: undefined,
    status: undefined,
    action: undefined,
  };
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listBulkJobs.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listBulkJobs.queryOptions({ input: listInput }),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <BulkActionsTab />
    </PrefetchBoundary>
  );
}
