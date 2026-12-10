import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SocialAccountsScreen } from "@/components/marketing/social/social-accounts-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.socialAccounts") };
}

export default async function SocialAccountsPage() {
  await requireFeature("socialPlanner");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SocialAccountsScreen />
    </HydrationBoundary>
  );
}
