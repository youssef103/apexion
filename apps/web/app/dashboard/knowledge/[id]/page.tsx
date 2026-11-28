import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { KnowledgeDetailScreen } from "@/components/knowledge/knowledge-detail-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Knowledge base · systemcraft",
};

export default async function KnowledgeBasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireFeature("knowledge");
  const { id } = await params;
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.knowledgeParity.getBase.queryOptions({ input: { id } }),
    ),
    queryClient.prefetchQuery(orpcServer.knowledge.get.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.knowledgeParity.listGaps.queryOptions(),
    ),
  ]);
  const knowledgeKeys = [
    orpcServer.knowledgeParity.key(),
    orpcServer.knowledge.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          knowledgeKeys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <KnowledgeDetailScreen baseId={id} />
    </HydrationBoundary>
  );
}
