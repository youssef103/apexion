import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";
import { TooltipProvider } from "@systemcraft/design-system/components";
import { AgencySidebar } from "@/components/agency/agency-sidebar";
import { DashboardChrome } from "@/components/dashboard/dashboard-chrome";
import { SiteHeader } from "@/components/dashboard/site-header";
import { PermissionDenied } from "@/components/agency/permission-denied";
import { TenantBanner } from "@/components/tenant/tenant-banner";
import { Providers } from "@/components/providers";
import { getLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { defaultLocale, isRtl } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { requireViewer } from "@/platform/auth/viewer";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

/** Must match `SIDEBAR_COOKIE_NAME` in the sidebar component. */
const SIDEBAR_COOKIE_NAME = "sidebar_state";

export default async function AgencyLayout({
  children,
}: {
  children: ReactNode;
}) {
  const viewer = await requireViewer(["ready"]);
  const current = viewer.current;
  const requestedLocale = await getLocale();
  const locale = hasLocale(routing.locales, requestedLocale)
    ? requestedLocale
    : defaultLocale;
  const queryClient = getQueryClient();
  queryClient.setQueryData(orpcServer.owner.getCurrent.queryKey(), current);
  await queryClient.prefetchQuery(orpcServer.tenant.getSession.queryOptions());
  await queryClient.prefetchQuery(orpcServer.features.get.queryOptions());

  const defaultOpen =
    (await cookies()).get(SIDEBAR_COOKIE_NAME)?.value !== "false";

  return (
    <Providers>
      <TooltipProvider>
        <HydrationBoundary state={dehydrate(queryClient)}>
          {current.agency || current.isSuperadmin ? (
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
                <AgencySidebar
                  variant="inset"
                  side={isRtl(locale) ? "right" : "left"}
                />
              }
              header={<SiteHeader />}
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <TenantBanner />
                <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
                  {children}
                </div>
              </div>
            </DashboardChrome>
          ) : (
            <PermissionDenied description="You need to belong to an agency to open this area. Ask your agency owner to add you." />
          )}
        </HydrationBoundary>
      </TooltipProvider>
    </Providers>
  );
}
