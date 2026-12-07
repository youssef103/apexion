import { getTranslations } from "next-intl/server";
import { SmartListsManager } from "@/features/crm/smart-lists";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("smartListsSystemcraft") };
}

export default async function SmartListsPage() {
  const t = await getTranslations("crm");
  await requireFeature("contacts");
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listSmartLists.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listSmartLists.queryOptions()),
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
    </PrefetchBoundary>
  );
}
