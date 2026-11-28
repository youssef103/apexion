import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";
import { DashboardAccentProvider } from "@/components/dashboard/accent-provider";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { DashboardChrome } from "@/components/dashboard/dashboard-chrome";
import { DashboardRealtime } from "@/components/dashboard/dashboard-realtime";
import { SiteHeader } from "@/components/dashboard/site-header";
import { TenantBanner } from "@/components/tenant/tenant-banner";
import { Providers } from "@/components/providers";
import { TooltipProvider } from "@systemcraft/design-system/components";

import { getLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { defaultLocale, isRtl } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { requireViewer } from "@/lib/auth/viewer";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

/** Must match `SIDEBAR_COOKIE_NAME` in `components/ui/sidebar.tsx`. */
const SIDEBAR_COOKIE_NAME = "sidebar_state";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const viewer = await requireViewer(["ready"]);
  const requestedLocale = await getLocale();
  const locale = hasLocale(routing.locales, requestedLocale)
    ? requestedLocale
    : defaultLocale;

  const queryClient = getQueryClient();
  queryClient.setQueryData(
    orpcServer.owner.getCurrent.queryKey(),
    viewer.current,
  );
  await queryClient.prefetchQuery(orpcServer.tenant.getSession.queryOptions());
  const widgetSettings = await queryClient.fetchQuery(
    orpcServer.widgetSettings.get.queryOptions({ input: {} }),
  );
  // The sidebar filters its items by these flags.
  const features = await queryClient.fetchQuery(
    orpcServer.features.get.queryOptions(),
  );
  await queryClient.prefetchQuery(
    orpcServer.notifications.unreadCount.queryOptions(),
  );
  if (features.inbox) {
    // The tab badge counts unread conversations on every dashboard page.
    await queryClient.prefetchQuery(orpcServer.inbox.list.queryOptions());
  }

  const defaultOpen =
    (await cookies()).get(SIDEBAR_COOKIE_NAME)?.value !== "false";

  return (
    <Providers>
      <HydrationBoundary state={dehydrate(queryClient)}>
        <DashboardAccentProvider initialColor={widgetSettings.settings.color}>
          <DashboardRealtime>
            <TooltipProvider>
              <DashboardChrome
                defaultOpen={defaultOpen}
                style={
                  {
                    "--sidebar-width": "calc(var(--spacing) * 72)",
                    "--sidebar-width-icon": "calc(var(--spacing) * 13)",
                    "--header-height": "calc(var(--spacing) * 12)",
                  } as CSSProperties
                }
                sidebar={
                  <AppSidebar
                    variant="inset"
                    side={isRtl(locale) ? "right" : "left"}
                  />
                }
                header={<SiteHeader />}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <TenantBanner />
                  {children}
                </div>
              </DashboardChrome>
            </TooltipProvider>
          </DashboardRealtime>
        </DashboardAccentProvider>
      </HydrationBoundary>
    </Providers>
  );
}
