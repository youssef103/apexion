"use client";

import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { NotificationsToggle } from "@/components/dashboard/notifications-toggle";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  ToggleGroup,
  ToggleGroupItem,
} from "@systemcraft/design-system/components";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { notificationPageOptions } from "@/lib/notifications/pages";
import { client, orpc } from "@/lib/orpc/client";
import { inboxRoute, routes, workflowBuilderRoute } from "@/lib/routes";
import type { Notification, NotificationFilter } from "@systemcraft/shared";
import { localizedHref } from "@/i18n/links";

function entityHref(notification: Notification, locale: string): string {
  if (notification.entityType === "conversation") {
    return localizedHref(
      inboxRoute({ conversationId: notification.entityId }),
      locale,
    );
  }
  if (notification.entityType === "appointment") {
    return localizedHref(
      `${routes.appointments}?${new URLSearchParams({ appointmentId: notification.entityId })}`,
      locale,
    );
  }
  if (notification.entityType === "workflow") {
    return localizedHref(workflowBuilderRoute(notification.entityId), locale);
  }
  return localizedHref(
    `${routes.knowledge}?${new URLSearchParams({ sourceId: notification.entityId })}`,
    locale,
  );
}

function formatTimestamp(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function translationParams(
  params: Notification["params"],
): Record<string, string | number | Date> {
  const result: Record<string, string | number | Date> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" || typeof value === "number") {
      result[key] = value;
    }
  }
  return result;
}

export function NotificationsScreen() {
  const t = useTranslations();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const list = useInfiniteQuery(
    orpc.notifications.list.infiniteOptions(notificationPageOptions(filter)),
  );
  const { data: unread } = useQuery(
    orpc.notifications.unreadCount.queryOptions(),
  );

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.notifications.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.owner.getCurrent.key() }),
    ]);
  };

  const markOne = useMutation({
    mutationFn: (id: string) => client.notifications.markRead({ id }),
    onSuccess: invalidate,
  });
  const markAll = useMutation({
    mutationFn: () => client.notifications.markAllRead(),
    onSuccess: invalidate,
  });

  const notifications = list.data ?? [];

  return (
    <div className="flex flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("notifications.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("notifications.description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationsToggle />
          <Button
            variant="outline"
            size="sm"
            disabled={!unread?.count || markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            <CheckCheckIcon className="size-4" />
            {t("notifications.markAllAsRead")}
          </Button>
        </div>
      </div>

      <Card className="divide-y overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3">
          <ToggleGroup
            value={[filter]}
            onValueChange={(value) => {
              const next = value[0];
              if (next === "all" || next === "unread" || next === "read") {
                setFilter(next);
              }
            }}
            variant="outline"
            size="sm"
            aria-label={t("notifications.filtersLabel")}
          >
            <ToggleGroupItem value="all">
              {t("notifications.filters.all")}
            </ToggleGroupItem>
            <ToggleGroupItem value="unread">
              {t("notifications.filters.unread")}
            </ToggleGroupItem>
            <ToggleGroupItem value="read">
              {t("notifications.filters.read")}
            </ToggleGroupItem>
          </ToggleGroup>
          {unread?.count ? (
            <Badge variant="secondary">{unread.count}</Badge>
          ) : null}
        </div>

        {list.isError && !list.data ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <EmptyHeader>
              <EmptyTitle>{t("notifications.loadFailed")}</EmptyTitle>
              <EmptyDescription>
                {t("notifications.loadFailedHint")}
              </EmptyDescription>
            </EmptyHeader>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void list.refetch()}
            >
              {t("common.retry")}
            </Button>
          </div>
        ) : list.isPending ? (
          <LoadingRegion label={t("common.loading")} className="p-6">
            <SkeletonRows rows={6} />
          </LoadingRegion>
        ) : notifications.length === 0 ? (
          <Empty className="border-0">
            <EmptyHeader>
              <EmptyMedia>
                <BellIcon className="size-5" />
              </EmptyMedia>
              <EmptyTitle>
                {filter === "all"
                  ? t("notifications.empty")
                  : t("notifications.emptyFiltered")}
              </EmptyTitle>
              <EmptyDescription>
                {t("notifications.description")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {notifications.map((notification) => (
              <div key={notification.id} className="flex items-start gap-3 p-4">
                <span
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${
                    notification.readAt ? "bg-muted" : "bg-primary"
                  }`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <Link
                    href={entityHref(notification, locale)}
                    className="rounded text-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                    onClick={() => {
                      if (!notification.readAt) markOne.mutate(notification.id);
                    }}
                  >
                    {t(
                      notification.titleKey,
                      translationParams(notification.params),
                    )}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {t(
                      notification.bodyKey,
                      translationParams(notification.params),
                    )}
                  </p>
                  <time
                    dateTime={notification.createdAt}
                    className="mt-1 block text-xs text-muted-foreground tabular-nums"
                  >
                    {formatTimestamp(notification.createdAt, locale)}
                  </time>
                </div>
                {!notification.readAt ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("notifications.markAsRead")}
                    disabled={markOne.isPending}
                    onClick={() => markOne.mutate(notification.id)}
                  >
                    <CheckCheckIcon className="size-4" />
                  </Button>
                ) : null}
              </div>
            ))}
            {list.hasNextPage ? (
              <div className="p-3 text-center">
                {list.isFetchNextPageError && !list.isFetchingNextPage ? (
                  <p
                    role="status"
                    className="mb-2 text-sm text-muted-foreground"
                  >
                    {t("notifications.loadFailedHint")}
                  </p>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={list.isFetching}
                  onClick={() =>
                    void list.fetchNextPage({ cancelRefetch: false })
                  }
                >
                  {list.isFetchingNextPage
                    ? t("notifications.loadingMore")
                    : list.isFetchNextPageError
                      ? t("common.retry")
                      : t("notifications.loadMore")}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
