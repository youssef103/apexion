import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CalendarWidgetsScreen } from "@/features/calendar-widgets";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendarWidgets");
  return { title: t("metaTitle") };
}

export default async function CalendarWidgetsPage() {
  await requireFeature("bookingWidgets");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.calendarWidgets.list.queryOptions(),
  );
  const key = orpcServer.calendarWidgets.list.key();

  return (
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <CalendarWidgetsScreen />
    </HydrationBoundary>
  );
}
