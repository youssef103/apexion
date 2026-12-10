import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { FeaturesScreen } from "@/components/features/features-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Features · systemcraft",
};

export default async function FeaturesPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.features.getPolicy.queryOptions());
  const featuresKey = orpcServer.features.getPolicy.key();

  return (
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: featuresKey }, query),
      })}
    >
      <FeaturesScreen />
    </HydrationBoundary>
  );
}
