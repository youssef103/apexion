import { getTranslations } from "next-intl/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { findMembershipByUserId } from "@systemcraft/db";
import { requireViewer } from "@/platform/auth/viewer";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { CompanySettingsScreen } from "@/components/settings/company-settings-screen";
import { PlaceholderScreen } from "@/components/settings/placeholder-screen";
import { UsersScreen } from "@/components/settings/users-screen";
import { ExternalTrackingScreen } from "@/components/settings/external-tracking-screen";
import { CustomFieldsScreen } from "@/components/settings/custom-fields-screen";
import { TagsScreen } from "@/components/settings/tags-screen";
import { ImportDataScreen } from "@/components/settings/import-data-screen";
import { CalendarsScreen } from "@/components/settings/calendars-screen";
import { EmailServicesScreen } from "@/components/settings/email-services-screen";
import { PhoneSystemScreen } from "@/components/settings/phone-system-screen";
import { CustomValuesScreen } from "@/components/settings/custom-values-screen";
import { AuditLogsScreen } from "@/components/settings/audit-logs-screen";
import { IntegrationsScreen } from "@/components/settings/integrations-screen";
import { PrivateIntegrationsScreen } from "@/components/settings/private-integrations-screen";
import { BillingScreen } from "@/components/settings/billing-screen";
import { agencySettingsSectionRoute } from "@/lib/routes";
import {
  agencySettingsSlugs,
  settingsSlugs,
  settingsGroups,
} from "@/lib/settings/sections";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("metaTitle") };
}

export default async function SettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const t = await getTranslations("settings");
  const { section } = await params;
  if (agencySettingsSlugs.includes(section)) {
    redirect(agencySettingsSectionRoute(section));
  }
  if (!settingsSlugs.includes(section)) notFound();

  if (section === "company") {
    const queryClient = getQueryClient();
    await queryClient.prefetchQuery(orpcServer.workspace.get.queryOptions());
    await queryClient.prefetchQuery(orpcServer.owner.getCurrent.queryOptions());
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <CompanySettingsScreen />
      </HydrationBoundary>
    );
  }

  const crmBacked: Record<string, () => React.ReactNode> = {
    "custom-fields": () => <CustomFieldsScreen />,
    "import-data": () => <ImportDataScreen />,
    calendars: () => <CalendarsScreen />,
    "email-services": () => <EmailServicesScreen />,
    "phone-system": () => <PhoneSystemScreen />,
    integrations: () => <IntegrationsScreen />,
    "private-integrations": () => <PrivateIntegrationsScreen />,
    billing: () => <BillingScreen />,
  };
  if (section === "custom-values" || section === "audit-logs") {
    const queryClient = getQueryClient();
    if (section === "custom-values") {
      await queryClient.prefetchQuery(
        orpcServer.customValues.list.queryOptions(),
      );
    } else {
      await Promise.all([
        queryClient.prefetchQuery(orpcServer.auditLogs.list.queryOptions()),
        queryClient.prefetchQuery(orpcServer.auditLogs.getSettings.queryOptions()),
      ]);
    }
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        {section === "custom-values" ? (
          <CustomValuesScreen />
        ) : (
          <AuditLogsScreen />
        )}
      </HydrationBoundary>
    );
  }

  if (section === "tags") {
    const queryClient = getQueryClient();
    await queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions());
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <TagsScreen />
      </HydrationBoundary>
    );
  }

  if (crmBacked[section]) return crmBacked[section]();

  if (section === "external-tracking") {
    const queryClient = getQueryClient();
    await queryClient.prefetchQuery(
      orpcServer.externalTracking.get.queryOptions(),
    );
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <ExternalTrackingScreen />
      </HydrationBoundary>
    );
  }

  if (section === "users") {
    const viewer = await requireViewer(["ready"]);
    const membership = await findMembershipByUserId(viewer.current.owner.id);
    if (membership?.member.role === "member") {
      return (
        <PlaceholderScreen
          title={t("users.title")}
          description={t("users.noPermission")}
        />
      );
    }
    const queryClient = getQueryClient();
    await queryClient.prefetchQuery(orpcServer.users.list.queryOptions());
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <UsersScreen />
      </HydrationBoundary>
    );
  }

  const current = settingsGroups
    .flatMap((group) => group.sections)
    .find((item) => item.slug === section);
  return (
    <PlaceholderScreen
      title={current?.title ?? section}
      description={current?.description ?? ""}
    />
  );
}
