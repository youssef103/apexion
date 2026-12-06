import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalFiles } from "@/components/portal/portal-files";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return {
    title: t("portal.visitor.metaFiles"),
    robots: { index: false, follow: false },
  };
}

export default async function PortalFilesPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.portal.clientFiles.queryOptions());

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PortalFiles />
    </HydrationBoundary>
  );
}
