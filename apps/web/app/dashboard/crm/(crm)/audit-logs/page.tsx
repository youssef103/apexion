import { getTranslations } from "next-intl/server";
import { AuditLogsScreen } from "@/features/crm/audit";
import { orpcServer } from "@/lib/orpc/server";
import { requireCapability } from "@/lib/features/require-capability";
import { requireFeature } from "@/lib/features/require-feature";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("auditLogsSystemcraft") };
}

export default async function AuditLogsPage() {
  // The trail is workspace-wide sensitive data, so it needs the same
  // permission as the settings audit-logs section, not just the feature flag.
  await requireFeature("contacts");
  await requireCapability("settings.manage");
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listAuditEvents.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listAuditEvents.queryOptions(),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <AuditLogsScreen />
    </PrefetchBoundary>
  );
}
