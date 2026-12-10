"use client";

import { useTranslations } from "next-intl";

import { Link, usePathname } from "@/i18n/navigation";
import type { ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { REPORT_TABS } from "@/lib/reports/tabs";
import { routes, reportsTabRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";

const getTabs = (t: (key: string) => string) =>
  REPORT_TABS.map((tab) => ({ ...tab, label: t(tab.labelKey) }));

export default function ReportsLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("reports");
  const pathname = usePathname();
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const TABS = getTabs(t).filter((tab) =>
    isLocationFeatureEnabled(features, tab.flag),
  );
  const inBuilder = pathname.startsWith(`${routes.reports}/custom-reports/`);

  if (inBuilder) {
    return (
      <>
        <style>{`
          [data-slot="sidebar"] { display: none !important; }
          [data-slot="sidebar"] + div > header { display: none !important; }
        `}</style>
        {children}
      </>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="min-w-0">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("layout.heading")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("layout.subtitle")}
        </p>
      </div>
      <nav
        aria-label={t("layout.tabAria")}
        className="-mb-2 flex [scrollbar-width:none] items-center gap-x-5 overflow-x-auto border-b [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((tab) => {
          const href = reportsTabRoute(tab.slug);
          const active = pathname === href;
          return (
            <Link
              key={tab.slug}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 border-b-2 pb-3 text-[13px] font-medium whitespace-nowrap transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
