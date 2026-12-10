"use client";

import {
  BarChart3Icon,
  CalendarDaysIcon,
  FileSpreadsheetIcon,
  LayersIcon,
  ListIcon,
  MailPlusIcon,
  PenSquareIcon,
  RepeatIcon,
  RssIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { marketingAreaRoute } from "@/lib/routes";

type NavItem = { slug: string; labelKey: string; icon: LucideIcon };

export const SOCIAL_NAV: NavItem[] = [
  { slug: "", labelKey: "nav.posts", icon: ListIcon },
  { slug: "calendar", labelKey: "nav.calendar", icon: CalendarDaysIcon },
  { slug: "compose", labelKey: "nav.compose", icon: PenSquareIcon },
  { slug: "accounts", labelKey: "nav.accounts", icon: UsersRoundIcon },
  { slug: "queue", labelKey: "nav.queue", icon: LayersIcon },
  { slug: "recurring", labelKey: "nav.recurring", icon: RepeatIcon },
  { slug: "rss", labelKey: "nav.rss", icon: RssIcon },
  { slug: "bulk", labelKey: "nav.bulk", icon: FileSpreadsheetIcon },
  { slug: "invites", labelKey: "nav.invites", icon: MailPlusIcon },
  { slug: "analytics", labelKey: "nav.analytics", icon: BarChart3Icon },
];

const BASE = marketingAreaRoute("social-planner");

/** Typed for `Link`/`router.push`; the cast is confined here. */
type SocialHref = ComponentProps<typeof Link>["href"] &
  Parameters<ReturnType<typeof useRouter>["push"]>[0];

export function socialHref(slug: string): SocialHref {
  return (slug ? `${BASE}/${slug}` : BASE) as SocialHref;
}

export function SocialNav() {
  const t = useTranslations("marketing.socialPlanner");
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("nav.label")}
      className="-mx-1 flex gap-1 overflow-x-auto border-b px-1 pb-px"
    >
      {SOCIAL_NAV.map(({ slug, labelKey, icon: Icon }) => {
        const href = socialHref(slug);
        const hrefString = String(href);
        const active = slug ? pathname.startsWith(hrefString) : pathname === hrefString;
        return (
          <Link
            key={slug || "posts"}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {t(labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
