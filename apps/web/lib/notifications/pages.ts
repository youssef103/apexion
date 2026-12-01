import type {
  ListNotificationsResult,
  Notification,
  NotificationFilter,
} from "@systemcraft/shared";
import type { InfiniteData } from "@tanstack/react-query";

const PAGE_SIZE = 50;

export function notificationPageOptions(filter: NotificationFilter) {
  return {
    initialPageParam: 0,
    input: (offset: number) => ({ filter, offset, limit: PAGE_SIZE + 1 }),
    getNextPageParam: (
      lastPage: ListNotificationsResult,
      _pages: ListNotificationsResult[],
      offset: number,
    ) =>
      lastPage.notifications.length > PAGE_SIZE
        ? offset + PAGE_SIZE
        : undefined,
    select: ({ pages }: InfiniteData<ListNotificationsResult, number>) => {
      const byId = new Map<string, Notification>();
      for (const page of pages) {
        for (const notification of page.notifications.slice(0, PAGE_SIZE)) {
          if (!byId.has(notification.id)) {
            byId.set(notification.id, notification);
          }
        }
      }
      return [...byId.values()];
    },
  };
}
