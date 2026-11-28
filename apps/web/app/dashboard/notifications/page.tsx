import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotificationsScreen } from "@/components/notifications/notifications-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: `${t("title")} · systemcraft` };
}

export default async function NotificationsPage() {
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.notifications.list.queryOptions({
        input: { filter: "all" },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.notifications.unreadCount.queryOptions(),
    ),
  ]);
  const keys = [
    orpcServer.notifications.key(),
    orpcServer.notifications.list.key({ input: { filter: "all" } }),
    orpcServer.notifications.unreadCount.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <NotificationsScreen />
    </HydrationBoundary>
  );
}
