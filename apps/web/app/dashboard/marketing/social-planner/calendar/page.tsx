import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SocialCalendarScreen } from "@/components/marketing/social/social-calendar-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.socialCalendar") };
}

export default async function SocialCalendarPage() {
  await requireFeature("socialCalendar");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SocialCalendarScreen />
    </HydrationBoundary>
  );
}
