import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RouteLoading } from "@/components/loading/route-loading";
import { DashboardScreen } from "@/components/dashboard/dashboard-screen";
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

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          (matchQuery({ queryKey: crmKey }, query) ||
            matchQuery({ queryKey: workflowKey }, query)),
      })}
    >
      <DashboardScreen />
    </HydrationBoundary>
  );
}
