import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { CRM_PAGE_SIZE_DEFAULT } from "@systemcraft/shared";
import { CrmScreen } from "@/components/crm/crm-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("companiesSystemcraft") };
}

export default async function CrmCompaniesPage() {
  await requireFeature("companies");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listCompanies.queryOptions({
        input: {
          filters: { groups: [] },
          page: 1,
          pageSize: CRM_PAGE_SIZE_DEFAULT,
        },
      }),
    ),
  ]);
  const keys = [
    orpcServer.crm.getSettings.key(),
    orpcServer.crm.listCompanies.key(),
  ];

  return (
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <CrmScreen section="companies" />
    </HydrationBoundary>
  );
}
