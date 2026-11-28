import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { AgencyOverview } from "@/components/agency/agency-overview";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Agency · systemcraft",
};

export default async function AgencyPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.agency.listWorkspaces.queryOptions(),
  );

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AgencyOverview />
    </HydrationBoundary>
  );
}
