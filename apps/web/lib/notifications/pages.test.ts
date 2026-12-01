import assert from "node:assert/strict";
import test from "node:test";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { ListNotificationsInput, Notification } from "@systemcraft/shared";
import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import * as pages from "./pages.ts";

test("notification history loads beyond 100 rows and stops at the last full page", async () => {
  const rows: Notification[] = Array.from({ length: 150 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    workspaceId: "11111111-1111-4111-8111-111111111111",
    recipientMemberId: "22222222-2222-4222-8222-222222222222",
    type: "handoff",
    titleKey: "notifications.handoff.title",
    bodyKey: "notifications.handoff.body",
    params: {},
    entityType: "conversation",
    entityId: "33333333-3333-4333-8333-333333333333",
    readAt: null,
    createdAt: "2026-12-01T10:00:00Z",
  }));
  const orpc = createTanstackQueryUtils({
    notifications: {
      list: async ({ offset, limit }: ListNotificationsInput) => ({
        notifications: rows.slice(offset, offset + limit),
      }),
    },
  });
  const options = orpc.notifications.list.infiniteOptions(
    pages.notificationPageOptions("all"),
  );
  const queryClient = new QueryClient();
  await queryClient.prefetchInfiniteQuery(options);
  const observer = new InfiniteQueryObserver(queryClient, options);

  assert.deepEqual(observer.getCurrentResult().data, rows.slice(0, 50));
  assert.equal((await observer.fetchNextPage()).data?.length, 100);
  const last = await observer.fetchNextPage();
  assert.deepEqual(last.data, rows);
  assert.equal(last.hasNextPage, false);
});
