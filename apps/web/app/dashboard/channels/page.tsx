import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import type { Metadata } from "next";
import { ChannelsScreen } from "@/components/channels/channels-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Channels · systemcraft",
};

export default async function ChannelsPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(orpcServer.channels.list.queryOptions());
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ChannelsScreen />
    </HydrationBoundary>
  );
}
