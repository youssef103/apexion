import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WorkflowsScreen } from "@/components/workflows/workflows-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("workflows");
  return { title: t("metadata.list") };
}

export default async function WorkflowsPage() {
  await requireFeature("workflows");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.workflows.list.queryOptions({
      input: {
        folderId: null,
        view: "all",
        search: "",
        page: 1,
        pageSize: 10,
      },
    }),
  );
  await queryClient.prefetchQuery(
    orpcServer.workflows.list.queryOptions({
      input: {
        folderId: null,
        view: "needsReview",
        search: "",
        page: 1,
        pageSize: 5,
      },
    }),
  );
  await queryClient.prefetchQuery(
    orpcServer.workflows.listFolders.queryOptions(),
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
      <WorkflowsScreen />
    </HydrationBoundary>
  );
}
