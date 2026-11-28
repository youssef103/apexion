import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { BulkTab } from "@/components/crm/bulk/bulk-tab";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("bulkActionsSystemcraft") };
}

export default async function BulkPage() {
  const t = await getTranslations("crm");
  await requireFeature("contacts");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.crm.listImportRuns.queryOptions());
  const keys = [orpcServer.crm.listImportRuns.key()];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-3xl tracking-[-0.04em]">
            Bulk actions &amp; imports
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("whatHasBeenDoneToYourRecordsInBulkMostRecentFirst")}
          </p>
        </div>
        <BulkTab />
      </div>
    </HydrationBoundary>
  );
}
