"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, usePathname } from "@/i18n/navigation";
import type { FeatureFlagId } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { type AppRoute, routes } from "@/lib/routes";
import { isLocationFeatureEnabled } from "@systemcraft/shared";

type CrmTab = {
  title: string;
  href: AppRoute;
  isActive: (pathname: string) => boolean;
  /** Hidden when the workspace has this feature switched off. */
  flag?: FeatureFlagId;
  /** The tab's screen renders no `<h1>`, so the layout adds a hidden one. */
  needsHeading?: boolean;
};

const crmTabs = (t: (key: string) => string): readonly CrmTab[] => [
  {
    title: t("contacts"),
    href: routes.crm,
    // Contacts is active on the tab itself and on the contact detail routes.
    isActive: (pathname) =>
      pathname === routes.crm || pathname.startsWith(`${routes.crm}/contacts/`),
    flag: "contacts",
    needsHeading: true,
  },
  {
    title: t("smartLists"),
    href: routes.crmSmartLists,
    isActive: (pathname) =>
      pathname === routes.crmSmartLists ||
      pathname.startsWith(`${routes.crm}/smart-lists/`),
    flag: "contacts",
  },
  {
    title: t("bulkActions"),
    href: routes.crmBulk,
    isActive: (pathname) => pathname === routes.crmBulk,
    flag: "contacts",
  },
  {
    title: t("customFields"),
    href: routes.crmCustomFields,
    isActive: (pathname) => pathname === routes.crmCustomFields,
    flag: "contacts",
  },
  {
    title: t("tasks"),
    href: routes.crmTasks,
    isActive: (pathname) => pathname === routes.crmTasks,
    flag: "contacts",
  },
  {
    title: t("companies"),
    href: routes.crmCompanies,
    isActive: (pathname) => pathname === routes.crmCompanies,
    flag: "companies",
    needsHeading: true,
  },
];

export default function CrmTabsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations("crm");
  const pathname = usePathname();
  // Hydrated by the dashboard layout, so the tab bar renders in its final state.
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());

  const visibleTabs = crmTabs(t).filter(
    (tab) => !tab.flag || isLocationFeatureEnabled(features, tab.flag),
  );

  const activeTab = visibleTabs.find((tab) => tab.isActive(pathname));

  return (
    <div className="flex h-[calc(100svh-var(--header-height)-1rem)] min-h-0 w-full flex-col overflow-hidden">
      {activeTab?.needsHeading ? (
        <h1 className="sr-only">{activeTab.title}</h1>
      ) : null}
      <div className="mx-auto w-full max-w-7xl px-4 lg:px-6">
        <nav
          aria-label={t("crmSections")}
          className="flex items-end gap-5 border-b"
        >
          {visibleTabs.map((tab) => {
            const active = tab.isActive(pathname);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px border-b-2 pt-1 pb-2.5 text-sm transition-colors ${
                  active
                    ? "border-brand text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.title}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {children}
      </div>
    </div>
  );
}
