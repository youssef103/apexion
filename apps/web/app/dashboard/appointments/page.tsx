import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { AppointmentsScreen } from "@/features/appointments";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("appointments");
  return { title: t("metaTitle") };
}

export default async function AppointmentsPage() {
  await requireFeature("appointments");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.appointments.listTypes.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.appointments.getSettings.queryOptions(),
    ),
    queryClient.prefetchQuery(
      orpcServer.appointments.listAppointments.queryOptions({
        input: { range: "upcoming" },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.appointments.listAppointments.queryOptions({
        input: { range: "past" },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.calendarConnection.getStatus.queryOptions(),
    ),
    queryClient.prefetchQuery(
      orpcServer.appointments.listBlocks.queryOptions({ input: {} }),
    ),
    queryClient.prefetchQuery(
      orpcServer.workspaceCalendars.list.queryOptions(),
    ),
    queryClient.prefetchQuery(
      orpcServer.workspaceCalendars.connections.queryOptions(),
    ),
  ]);
  const keys = [
    orpcServer.appointments.listTypes.key(),
    orpcServer.appointments.getSettings.key(),
    orpcServer.appointments.listAppointments.key({
      input: { range: "upcoming" },
    }),
    orpcServer.appointments.listAppointments.key({
      input: { range: "past" },
    }),
    orpcServer.calendarConnection.getStatus.key(),
    orpcServer.appointments.listBlocks.key({ input: {} }),
    orpcServer.workspaceCalendars.list.key(),
    orpcServer.workspaceCalendars.connections.key(),
  ];

  return (
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <AppointmentsScreen />
    </HydrationBoundary>
  );
}
