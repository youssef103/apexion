import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import BulkActionsTab from "@/components/crm/opportunities/bulk-actions-tab";
import { orpcServer } from "@/lib/orpc/server";
import { requireFeature } from "@/lib/features/require-feature";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("bulkActionsSystemcraft") };
}

export default async function OpportunitiesBulkActionsPage() {
  await requireFeature("pipeline");
  const queryClient = getQueryClient();
  const listInput = {
    page: 1,
    pageSize: 100,
    from: undefined,
    to: undefined,
    status: undefined,
    action: undefined,
  };
  await queryClient.prefetchQuery(
    orpcServer.crm.listBulkJobs.queryOptions({ input: listInput }),
  );
  const keys = [orpcServer.crm.listBulkJobs.key()];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <BulkActionsTab />
    </HydrationBoundary>
  );
}
