import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { ImportWizard } from "@/components/crm/import/import-wizard";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { routes } from "@/lib/routes";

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

  await queryClient.prefetchQuery(orpcServer.crm.listImportRuns.queryOptions());
  const keys = [orpcServer.crm.listImportRuns.key()];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 lg:px-6 lg:py-8">
      <HydrationBoundary
        state={dehydrate(queryClient, {
          shouldDehydrateQuery: (query) =>
            defaultShouldDehydrateQuery(query) &&
            keys.some((key) => matchQuery({ queryKey: key }, query)),
        })}
      >
        <ImportWizard />
      </HydrationBoundary>
    </div>
  );
}
