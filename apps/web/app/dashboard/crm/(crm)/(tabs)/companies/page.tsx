import { getTranslations } from "next-intl/server";
import { CRM_PAGE_SIZE_DEFAULT } from "@systemcraft/shared";
import { CompaniesTab } from "@/features/crm/companies";
import { CrmScreen } from "@/features/crm/shared";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("companiesSystemcraft") };
}

export default async function CrmCompaniesPage() {
  await requireFeature("companies");
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.getSettings.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.listCompanies.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listCompanies.queryOptions({
            input: {
              filters: { groups: [] },
              page: 1,
              pageSize: CRM_PAGE_SIZE_DEFAULT,
            },
          }),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <CrmScreen withSettings>
        <CompaniesTab />
      </CrmScreen>
    </PrefetchBoundary>
  );
}
