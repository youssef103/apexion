import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SocialPostsScreen } from "@/components/marketing/social/social-posts-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.social") };
}

export default async function SocialPlannerPage() {
  await requireFeature("socialPlanner");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.marketing.socialPlanner.accounts.list.queryOptions({
        input: {},
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.marketing.socialPlanner.posts.list.queryOptions({
        input: { page: 1, pageSize: 50 },
      }),
    ),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SocialPostsScreen />
    </HydrationBoundary>
  );
}
