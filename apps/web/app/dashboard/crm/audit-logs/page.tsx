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
import { requireCapability } from "@/lib/features/require-capability";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("auditLogsSystemcraft") };
}

export default async function AuditLogsPage() {
  // The trail is workspace-wide sensitive data, so it needs the same
  // permission as the settings audit-logs section, not just the feature flag.
  await requireFeature("contacts");
  await requireCapability("settings.manage");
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
