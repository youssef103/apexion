import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { KnowledgeScreen } from "@/components/knowledge/knowledge-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Knowledge bases · systemcraft",
};

export default async function KnowledgePage() {
  await requireFeature("knowledge");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.knowledgeParity.listBases.queryOptions(),
    ),
    queryClient.prefetchQuery(orpcServer.knowledge.get.queryOptions()),
  ]);
  const knowledgeKeys = [
    orpcServer.knowledgeParity.key(),
    orpcServer.knowledge.key(),
  ];

  return (
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          knowledgeKeys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <KnowledgeScreen />
    </HydrationBoundary>
  );
}
