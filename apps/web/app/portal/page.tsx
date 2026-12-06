import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalOverview } from "@/components/portal/portal-overview";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return {
    title: t("portal.visitor.metaHome"),
    robots: { index: false, follow: false },
  };
}

export default async function PortalHomePage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.portal.overview.queryOptions());

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PortalOverview />
    </HydrationBoundary>
  );
}
