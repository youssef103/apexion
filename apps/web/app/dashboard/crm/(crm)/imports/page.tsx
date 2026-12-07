import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { ImportWizard } from "@/features/crm/import";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { routes } from "@/lib/routes";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("importDataSystemcraft") };
}

/**
 * Imports touch every CRM object, so any one of the areas keeps the page
 * usable — the same guard the import procedures use.
 */
const ANY_CRM = ["pipeline", "contacts", "companies"] as const;

export default async function CrmImportsPage() {
  const queryClient = getQueryClient();
  const features = await queryClient.fetchQuery(
    orpcServer.features.get.queryOptions(),
  );
  if (ANY_CRM.every((flag) => !features[flag])) {
    redirect(routes.dashboard);
  }

  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listImportRuns.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listImportRuns.queryOptions()),
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 lg:px-6 lg:py-8">
      <PrefetchBoundary queries={queries}>
        <ImportWizard />
      </PrefetchBoundary>
    </div>
  );
}
