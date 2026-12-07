"use client";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

import { Link } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import { type AppRoute, routes } from "@/lib/routes";

type OpportunityTab = {
  title: string;
  href: AppRoute;
  isActive: (pathname: string) => boolean;
};

const tabs = (t: (key: string) => string): readonly OpportunityTab[] => [
  {
    title: t("opportunities"),
    href: routes.crmOpportunities,
    isActive: (pathname) => pathname === routes.crmOpportunities,
  },
  {
    title: t("forecast"),
    href: routes.crmOpportunitiesForecast,
    isActive: (pathname) => pathname === routes.crmOpportunitiesForecast,
  },
  {
    title: t("pipelines"),
    href: routes.crmOpportunitiesPipelines,
    isActive: (pathname) => pathname === routes.crmOpportunitiesPipelines,
  },
  {
    title: t("bulkActions"),
    href: routes.crmOpportunitiesBulkActions,
    isActive: (pathname) => pathname === routes.crmOpportunitiesBulkActions,
  },
];

/**
 * The shared Opportunities header and tab bar. The height matches the other
 * CRM tabbed pages so the dashboard keeps its viewport-sized layout.
 */
export function OpportunitiesShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations("crm");
  const pathname = usePathname();

  return (
    <div className="flex h-[calc(100svh-var(--header-height)-1rem)] min-h-0 w-full flex-col overflow-hidden">
      <div className="mx-auto w-full max-w-7xl px-4 pt-4 lg:px-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("opportunities")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("trackYourDealsAcrossEveryStageOfYourPipeline")}
          </p>
        </div>
        <nav
          aria-label={t("opportunitySections")}
          className="mt-3 flex items-end gap-5 border-b"
        >
          {tabs(t).map((tab) => {
            const active = tab.isActive(pathname);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px border-b-2 pt-1 pb-2.5 text-sm transition-[color,border-color] duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                  active
                    ? "border-brand text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.title}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-4 lg:px-6">
          {children}
        </div>
      </div>
    </div>
  );
}
