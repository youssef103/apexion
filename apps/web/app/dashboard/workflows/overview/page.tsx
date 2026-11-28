import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WorkflowsOverviewScreen } from "@/components/workflows/workflows-overview-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("workflows");
  return { title: t("metadata.overview") };
}

export default async function WorkflowsOverviewPage() {
  await requireFeature("workflows");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.workflows.overview.queryOptions());
  const key = orpcServer.workflows.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <WorkflowsOverviewScreen />
    </HydrationBoundary>
  );
}
