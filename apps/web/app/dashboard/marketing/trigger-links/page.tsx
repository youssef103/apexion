import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TriggerLinksScreen } from "@/components/marketing/trigger-links-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.trigger") };
}

export default async function TriggerLinksPage() {
  await requireFeature("triggerLinks");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.marketing.triggerLinks.list.queryOptions({
      input: { page: 1, pageSize: 20 },
    }),
  );
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <TriggerLinksScreen />
    </HydrationBoundary>
  );
}
