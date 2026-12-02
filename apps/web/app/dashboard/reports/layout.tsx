"use client";

import { useTranslations } from "next-intl";

import Link from "next/link";
import { usePathname } from "@/i18n/navigation";
import type { ReactNode } from "react";
import { routes, reportsTabRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";

const getTabs = (t: (key: string) => string) =>
  [
    { slug: "custom-reports", label: t("layout.custom") },
    { slug: "google-ads-report", label: t("ads.googleTitle") },
    { slug: "meta-ads-report", label: t("ads.metaTitle") },
    { slug: "attribution-report", label: t("attribution.heading") },
    { slug: "call-report", label: t("call.heading") },
    { slug: "agent-report", label: t("agent.heading") },
    { slug: "appointment-report", label: t("appointment.heading") },
    { slug: "local-marketing-audit", label: t("audit.heading") },
  ] as const;

export default function ReportsLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("reports");
  const pathname = usePathname();
  const TABS = getTabs(t);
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
        className="-mb-2 flex items-center gap-x-5 overflow-x-auto border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
