import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { CalendarsManagerScreen } from "@/features/appointments";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("appointments");
  return { title: t("calendars.metaTitle") };
}

export default async function CalendarsPage() {
  await requireFeature("appointments");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.calendarConnection.getStatus.queryOptions(),
    ),
    queryClient.prefetchQuery(
      orpcServer.workspaceCalendars.list.queryOptions(),
    ),
    queryClient.prefetchQuery(orpcServer.appointments.listTypes.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.appointments.getSettings.queryOptions(),
    ),
  ]);
  const keys = [
    orpcServer.calendarConnection.getStatus.key(),
    orpcServer.workspaceCalendars.list.key(),
    orpcServer.appointments.listTypes.key(),
    orpcServer.appointments.getSettings.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <CalendarsManagerScreen />
    </HydrationBoundary>
  );
}
