import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { PortalFiles } from "@/components/portal/portal-files";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Files · Client portal",
};

export default async function PortalFilesPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.portal.clientFiles.queryOptions());

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PortalFiles />
    </HydrationBoundary>
  );
}
