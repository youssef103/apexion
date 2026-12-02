import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { SmartListsManager } from "@/components/crm/smart-lists/smart-lists-manager";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("smartListsSystemcraft") };
}

export default async function SmartListsPage() {
  const t = await getTranslations("crm");
  await requireFeature("contacts");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.listSmartLists.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.listCustomFields.queryOptions()),
  ]);
  const keys = [
    orpcServer.crm.listSmartLists.key(),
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
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("smartLists")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("savedViewsOfYourContactsTableReadyToApplyWithOneClick")}
          </p>
        </div>
        <SmartListsManager />
      </div>
    </HydrationBoundary>
  );
}
