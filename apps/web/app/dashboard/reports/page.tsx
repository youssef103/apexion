import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { redirect } from "next/navigation";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { REPORT_TABS } from "@/lib/reports/tabs";
import { routes, reportsTabRoute } from "@/lib/routes";

export default async function ReportsIndexPage() {
  const features = await getQueryClient().fetchQuery(
    orpcServer.features.get.queryOptions(),
  );
  const first = REPORT_TABS.find((tab) =>
    isLocationFeatureEnabled(features, tab.flag),
  );
  redirect(first ? reportsTabRoute(first.slug) : routes.dashboard);
}
