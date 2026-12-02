import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { PortalOverview } from "@/components/portal/portal-overview";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Client portal · systemcraft",
};

export default async function PortalHomePage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.portal.overview.queryOptions());

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PortalOverview />
    </HydrationBoundary>
  );
}
