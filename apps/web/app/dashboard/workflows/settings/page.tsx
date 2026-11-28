import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WorkflowsSettingsScreen } from "@/components/workflows/workflows-settings-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("workflows");
  return { title: t("metadata.settings") };
}

export default async function WorkflowsSettingsPage() {
  await requireFeature("workflows");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.workflows.globalSettingsGet.queryOptions(),
  );
  const key = orpcServer.workflows.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <WorkflowsSettingsScreen />
    </HydrationBoundary>
  );
}
