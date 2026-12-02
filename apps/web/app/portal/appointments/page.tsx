import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { PortalAppointments } from "@/components/portal/portal-appointments";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Appointments · Client portal",
};

export default async function PortalAppointmentsPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.portal.clientAppointments.queryOptions(),
  );

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PortalAppointments />
    </HydrationBoundary>
  );
}
