import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotificationsScreen } from "@/components/notifications/notifications-screen";
import { notificationPageOptions } from "@/lib/notifications/pages";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: `${t("title")} · systemcraft` };
}

export default async function NotificationsPage() {
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchInfiniteQuery(
      orpcServer.notifications.list.infiniteOptions(
        notificationPageOptions("all"),
      ),
    ),
    queryClient.prefetchQuery(
      orpcServer.notifications.unreadCount.queryOptions(),
    ),
  ]);
  const notificationsKey = orpcServer.notifications.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: notificationsKey }, query),
      })}
    >
      <NotificationsScreen />
    </HydrationBoundary>
  );
}
