import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalAppointments } from "@/components/portal/portal-appointments";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return {
    title: t("portal.visitor.metaAppointments"),
    robots: { index: false, follow: false },
  };
}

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
