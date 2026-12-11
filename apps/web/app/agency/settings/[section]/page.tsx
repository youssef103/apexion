import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AgencySettingsLayout } from "@/components/agency/agency-settings-layout";
import { PermissionDenied } from "@/components/agency/permission-denied";
import { FeaturesScreen } from "@/components/features/features-screen";
import { AuditLogsScreen } from "@/components/settings/audit-logs-screen";
import { BillingScreen } from "@/components/settings/billing-screen";
import { CalendarsScreen } from "@/components/settings/calendars-screen";
import { CompanySettingsScreen } from "@/components/settings/company-settings-screen";
import { CustomFieldsScreen } from "@/components/settings/custom-fields-screen";
import { CustomValuesScreen } from "@/components/settings/custom-values-screen";
import { EmailServicesScreen } from "@/components/settings/email-services-screen";
import { ExternalTrackingScreen } from "@/components/settings/external-tracking-screen";
import { ImportDataScreen } from "@/components/settings/import-data-screen";
import { IntegrationsScreen } from "@/components/settings/integrations-screen";
import { PhoneSystemScreen } from "@/components/settings/phone-system-screen";
import { PlaceholderScreen } from "@/components/settings/placeholder-screen";
import { PrivateIntegrationsScreen } from "@/components/settings/private-integrations-screen";
import { UsersScreen } from "@/components/settings/users-screen";
import { requireViewer } from "@/platform/auth/viewer";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import {
  agencySectionCapability,
  agencySectionFeature,
  agencySettingsGroups,
  agencySettingsSlugs,
} from "@/lib/settings/sections";

export const metadata: Metadata = {
  title: "Agency settings · systemcraft",
};

const crmBacked: Record<string, () => ReactNode> = {
  "custom-fields": () => <CustomFieldsScreen />,
  "import-data": () => <ImportDataScreen />,
  calendars: () => <CalendarsScreen />,
  "phone-system": () => <PhoneSystemScreen />,
  integrations: () => <IntegrationsScreen />,
  "private-integrations": () => <PrivateIntegrationsScreen />,
  billing: () => <BillingScreen />,
};

export default async function AgencySettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!agencySettingsSlugs.includes(section)) notFound();

  const viewer = await requireViewer(["ready"]);
  const current = viewer.current;
  if (!current.agency) {
    return (
      <AgencySettingsLayout>
        <PermissionDenied description="You need to belong to an agency to change these settings. Ask your agency owner to add you." />
      </AgencySettingsLayout>
    );
  }

  const capability = agencySectionCapability(section);
  if (
    capability !== null &&
    !current.isSuperadmin &&
    !current.capabilities.includes(capability)
  ) {
    return (
      <AgencySettingsLayout>
        <PermissionDenied
          title="You can't open this setting"
          description="Ask your agency owner to change your role, then try again."
        />
      </AgencySettingsLayout>
    );
  }

  const feature = agencySectionFeature(section);
  if (feature) await requireFeature(feature);

  const queryClient = getQueryClient();
  let screen: ReactNode;

  if (section === "company") {
    await queryClient.prefetchQuery(orpcServer.workspace.get.queryOptions());
    screen = <CompanySettingsScreen />;
  } else if (section === "features") {
    await queryClient.prefetchQuery(orpcServer.features.getPolicy.queryOptions());
    screen = <FeaturesScreen />;
  } else if (section === "email-services") {
    await Promise.all([
      queryClient.prefetchQuery(orpcServer.mailboxes.list.queryOptions()),
      queryClient.prefetchQuery(orpcServer.mailboxes.getSignatures.queryOptions()),
    ]);
    screen = <EmailServicesScreen />;
  } else if (section === "custom-values") {
    await queryClient.prefetchQuery(
      orpcServer.customValues.list.queryOptions(),
    );
    screen = <CustomValuesScreen />;
  } else if (section === "audit-logs") {
    await Promise.all([
      queryClient.prefetchQuery(orpcServer.auditLogs.list.queryOptions()),
      queryClient.prefetchQuery(orpcServer.auditLogs.getSettings.queryOptions()),
    ]);
    screen = <AuditLogsScreen />;
  } else if (section === "external-tracking") {
    await queryClient.prefetchQuery(
      orpcServer.externalTracking.get.queryOptions(),
    );
    screen = <ExternalTrackingScreen />;
  } else if (section === "users") {
    await queryClient.prefetchQuery(orpcServer.users.list.queryOptions());
    screen = <UsersScreen />;
  } else if (section === "integrations") {
    await Promise.all([
      queryClient.prefetchQuery(
        orpcServer.calendarConnection.getStatus.queryOptions(),
      ),
      queryClient.prefetchQuery(orpcServer.media.driveStatus.queryOptions()),
    ]);
    screen = <IntegrationsScreen />;
  } else if (crmBacked[section]) {
    screen = crmBacked[section]();
  } else {
    const definition = agencySettingsGroups
      .flatMap((group) => group.sections)
      .find((item) => item.slug === section);
    screen = (
      <PlaceholderScreen
        title={definition?.title ?? section}
        description={definition?.description ?? ""}
      />
    );
  }

  return (
    <AgencySettingsLayout>
      <HydrationBoundary state={dehydrate(queryClient)}>
        {screen}
      </HydrationBoundary>
    </AgencySettingsLayout>
  );
}
