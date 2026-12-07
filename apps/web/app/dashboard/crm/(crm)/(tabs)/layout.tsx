"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { FeatureFlagId } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { type AppRoute, routes } from "@/lib/routes";

type CrmTab = {
  title: string;
  href: AppRoute;
  isActive: (pathname: string) => boolean;
  /** Hidden when the workspace has this feature switched off. */
  flag?: FeatureFlagId;
};

const crmTabs = (t: (key: string) => string): readonly CrmTab[] => [
  {
    title: t("contacts"),
    href: routes.crm,
    // Contacts is active on the tab itself and on the contact detail routes.
    isActive: (pathname) =>
      pathname === routes.crm || pathname.startsWith(`${routes.crm}/contacts/`),
    flag: "contacts",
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
    (tab) => !tab.flag || features[tab.flag],
  );

  return (
    <div className="flex h-[calc(100svh-var(--header-height)-1rem)] min-h-0 w-full flex-col overflow-hidden">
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
