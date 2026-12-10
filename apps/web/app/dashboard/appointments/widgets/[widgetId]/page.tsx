import { ORPCError } from "@orpc/client";
import { calendarWidgetIdSchema } from "@systemcraft/shared";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CalendarWidgetSettingsScreen } from "@/features/calendar-widgets";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendarWidgets");
  return { title: t("settings.title") };
}

export default async function CalendarWidgetSettingsPage({
  params,
}: {
  params: Promise<{ widgetId: string }>;
}) {
  await requireFeature("bookingWidgets");
  const parsed = calendarWidgetIdSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { widgetId } = parsed.data;

  const queryClient = getQueryClient();
  try {
    await Promise.all([
      queryClient.fetchQuery(
        orpcServer.calendarWidgets.get.queryOptions({ input: { widgetId } }),
      ),
      queryClient.prefetchQuery(orpcServer.calendarWidgets.list.queryOptions()),
    ]);
  } catch (error) {
    if (error instanceof ORPCError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const keys = [
    orpcServer.calendarWidgets.get.key({ input: { widgetId } }),
    orpcServer.calendarWidgets.list.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <CalendarWidgetSettingsScreen key={widgetId} widgetId={widgetId} />
    </HydrationBoundary>
  );
}
