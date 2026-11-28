import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdManagerScreen } from "@/components/marketing/ad-manager-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.ads") };
}

export default async function AdManagerPage() {
  await requireFeature("adManager");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.marketing.adManager.status.queryOptions({ input: {} }),
    ),
    queryClient.prefetchQuery(
      orpcServer.marketing.adManager.accounts.list.queryOptions({ input: {} }),
    ),
    queryClient.prefetchQuery(
      orpcServer.marketing.adManager.campaigns.list.queryOptions({
        input: { page: 1, pageSize: 20 },
      }),
    ),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AdManagerScreen />
    </HydrationBoundary>
  );
}
