import "server-only";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getQueryClient } from "@/lib/query/client";

export type PrefetchQuery = {
  queryKey: QueryKey;
  prefetch: (queryClient: QueryClient) => Promise<unknown>;
};

export async function PrefetchBoundary({
  queries,
  children,
}: {
  queries: readonly PrefetchQuery[];
  children: ReactNode;
}) {
  const queryClient = getQueryClient();
  await Promise.all(queries.map(({ prefetch }) => prefetch(queryClient)));
  const keys = queries.map(({ queryKey }) => queryKey);

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      {children}
    </HydrationBoundary>
  );
}
