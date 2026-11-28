import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CountdownTimersScreen } from "@/components/marketing/countdown-timers-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.countdown") };
}

export default async function CountdownTimersPage() {
  await requireFeature("countdownTimers");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.marketing.countdownTimers.list.queryOptions({
      input: { page: 1, pageSize: 20 },
    }),
  );
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <CountdownTimersScreen />
    </HydrationBoundary>
  );
}
