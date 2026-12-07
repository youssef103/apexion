"use client";

import { Settings2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { localizedHref } from "@/i18n/links";
import { usePathname } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

const ITEMS = [
  { label: "workflows", href: routes.workflows },
  { label: "overview", href: routes.workflowsOverview },
  {
    label: "settings",
    href: routes.workflowsSettings,
    icon: true,
  },
] as const;

/** GHL-style horizontal sub-navigation above the Workflows area. */
export function WorkflowsSubnav() {
  const t = useTranslations("workflows");
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <div className="flex shrink-0 items-center gap-4 border-b bg-background px-4">
      <span className="py-3 text-sm font-medium text-muted-foreground">
        {t("nav.automation")}
      </span>
      <nav className="flex items-center gap-1" aria-label={t("nav.sections")}>
        {ITEMS.map((item) => {
          const active =
            item.href === routes.workflows
              ? pathname === routes.workflows ||
                (pathname.startsWith(`${routes.workflows}/`) &&
                  !pathname.startsWith(routes.workflowsOverview) &&
                  !pathname.startsWith(routes.workflowsSettings))
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={localizedHref(item.href, locale)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-1.5 border-b-2 px-2 py-3 text-sm transition-colors",
                active
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {"icon" in item && item.icon ? (
                <Settings2Icon className="size-3.5" />
              ) : null}
              {t(`nav.${item.label}`)}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
