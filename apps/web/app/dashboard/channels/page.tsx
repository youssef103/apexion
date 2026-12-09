import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChannelsScreen } from "@/components/channels/channels-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("channels");
  return { title: `${t("title")} · systemcraft` };
}

export default async function ChannelsPage() {
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.channels.list.queryOptions()),
    queryClient.prefetchQuery(orpcServer.mailboxes.list.queryOptions()),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ChannelsScreen />
    </HydrationBoundary>
  );
}
