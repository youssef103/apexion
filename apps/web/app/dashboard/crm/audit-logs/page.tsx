import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { AuditLogsScreen } from "@/components/crm/audit-logs-screen";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("auditLogsSystemcraft") };
}

export default async function AuditLogsPage() {
  await requireFeature("contacts");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.crm.listAuditEvents.queryOptions(),
  );
  const key = orpcServer.crm.listAuditEvents.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <AuditLogsScreen />
    </HydrationBoundary>
  );
}
