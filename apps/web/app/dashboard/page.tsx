import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getNow } from "next-intl/server";
import { Suspense } from "react";
import { RouteLoading } from "@/components/loading/route-loading";
import { DashboardScreen } from "@/components/dashboard/dashboard-screen";
import { dashboardOpportunitiesOptions } from "@/lib/dashboard/opportunities";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export const metadata: Metadata = {
  title: "Dashboard · systemcraft",
};

export default function DashboardHomePage() {
  return (
    <Suspense fallback={<RouteLoading layout="dashboard" />}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const queryClient = getQueryClient();
  const asOf = (await getNow()).getTime();
  await queryClient.prefetchQuery(
    orpcServer.crm.listDashboardOpportunities.queryOptions(
      dashboardOpportunitiesOptions(
        orpcServer.crm.listOpportunities.key(),
        asOf,
      ),
    ),
  );
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.dashboard.getLayout.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.dashboard.getPersonalLayouts.queryOptions(),
    ),
  ]);
  await queryClient.prefetchQuery(
    orpcServer.crm.listOpportunities.queryOptions({
      input: { filters: { groups: [] }, page: 1, pageSize: 100 },
    }),
  );
  await queryClient.prefetchQuery(
    orpcServer.crm.listTasks.queryOptions({ input: { view: "all" } }),
  );
  await queryClient.prefetchQuery(orpcServer.crm.listPipelines.queryOptions());
  await queryClient.prefetchQuery(
    orpcServer.workflows.list.queryOptions({
      input: {
        folderId: null,
        view: "all",
        search: "",
        page: 1,
        pageSize: 100,
      },
    }),
  );
  const crmKey = orpcServer.crm.key();
  const workflowKey = orpcServer.workflows.key();
  const dashboardKey = orpcServer.dashboard.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          (matchQuery({ queryKey: crmKey }, query) ||
            matchQuery({ queryKey: workflowKey }, query) ||
            matchQuery({ queryKey: dashboardKey }, query)),
      })}
    >
      <DashboardScreen asOf={asOf} />
    </HydrationBoundary>
  );
}
