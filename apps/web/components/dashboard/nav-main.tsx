"use client";

import {
  BarChart3Icon,
  BellIcon,
  BookOpenIcon,
  BotIcon,
  BriefcaseIcon,
  CalendarDaysIcon,
  CalendarPlusIcon,
  ChevronRightIcon,
  ClockIcon,
  MessageCircleMoreIcon,
  PanelsTopLeftIcon,
  HouseIcon,
  ImagesIcon,
  InboxIcon,
  MegaphoneIcon,
  SettingsIcon,
  ShieldCheckIcon,
  type LucideIcon,
  UsersIcon,
  WorkflowIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { localizedHref } from "@/i18n/links";
import { CALENDAR_WIDGETS_ROUTE } from "@/features/calendar-widgets";
import { useEffect, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  MARKETING_AREAS,
  SITE_AREAS,
  type Capability,
  type LocationFeatureId,
  isLocationFeatureEnabled,
} from "@systemcraft/shared";
import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import {
  type AppRoute,
  marketingAreaRoute,
  marketingLandingRoute,
  type Route,
  routes,
  settingsSectionRoute,
  sitesAreaRoute,
  sitesLandingRoute,
} from "@/lib/routes";
import { workspaceSettingsGroups } from "@/lib/settings/sections";
import { cn } from "@/lib/utils";

export type NavItem = {
  titleKey: string;
  href: AppRoute;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
  /** Hidden when the workspace has this feature switched off. */
  flag?: LocationFeatureId;
  /** Hidden only when every listed feature is off. */
  flags?: readonly LocationFeatureId[];
  /** Hidden unless the viewer has this kind of account. */
  visibility?: "agency" | "superadmin";
  /** Hidden unless the session has this capability. */
  capability?: Capability;
  /** Shows the member's unread notification count on the item. */
  showUnreadCount?: boolean;
};

export type NavGroup = {
  labelKey: string;
  items: readonly NavItem[];
};

type SubLink = {
  key: string;
  label: string;
  href: Route;
  group?: string;
  matches?: (pathname: string) => boolean;
};

/** Every feature's changes, CRM included, live on one settings page. */
const AUDIT_LOG_ROUTE = routes.agencyAuditLogs;

export const navGroups: readonly NavGroup[] = [
  {
    labelKey: "workspace",
    items: [
      {
        titleKey: "dashboard",
        href: routes.dashboard,
        icon: HouseIcon,
        isActive: (pathname) => pathname === routes.dashboard,
      },
    ],
  },
  {
    labelKey: "support",
    items: [
      {
        titleKey: "inbox",
        href: routes.inbox,
        icon: InboxIcon,
        flag: "inbox",
        isActive: (pathname) =>
          pathname === routes.inbox || pathname.startsWith(`${routes.inbox}/`),
      },
      {
        titleKey: "notifications",
        href: routes.notifications,
        icon: BellIcon,
        capability: "conversations.manage",
        showUnreadCount: true,
        isActive: (pathname) => pathname === routes.notifications,
      },
    ],
  },
  {
    labelKey: "sales",
    items: [
      {
        titleKey: "opportunities",
        href: routes.crmOpportunities,
        icon: BriefcaseIcon,
        flag: "pipeline",
        isActive: (pathname) =>
          pathname === routes.crmOpportunities ||
          pathname.startsWith(`${routes.crmOpportunities}/`),
      },
      {
        titleKey: "contacts",
        href: routes.crm,
        icon: UsersIcon,
        flag: "contacts",
        // Active on the contacts tab, its sub-tabs, and contact detail pages —
        // everything under /dashboard/crm except the opportunity routes and
        // pages with their own item (audit logs).
        isActive: (pathname) =>
          pathname === routes.crm ||
          (pathname.startsWith(`${routes.crm}/`) &&
            pathname !== routes.crmPipeline &&
            pathname !== routes.crmAuditLogs &&
            !pathname.startsWith(routes.crmOpportunities)),
      },
      {
        titleKey: "appointments",
        href: routes.appointments,
        icon: CalendarDaysIcon,
        flag: "appointments",
        isActive: (pathname) => pathname === routes.appointments,
      },
      {
        titleKey: "calendarWidgets",
        href: CALENDAR_WIDGETS_ROUTE,
        icon: CalendarPlusIcon,
        flag: "bookingWidgets",
        isActive: (pathname) => pathname.startsWith(CALENDAR_WIDGETS_ROUTE),
      },
    ],
  },
  {
    labelKey: "marketing",
    items: [
      {
        titleKey: "marketing",
        href: routes.marketing,
        icon: MegaphoneIcon,
        flags: [
          "socialPlanner",
          "marketingEmails",
          "snippets",
          "countdownTimers",
          "triggerLinks",
          "brandBoards",
          "adManager",
          "affiliates",
        ],
        isActive: (pathname) =>
          pathname === routes.marketing ||
          pathname.startsWith(`${routes.marketing}/`),
      },
      {
        titleKey: "sites",
        href: routes.sites,
        icon: PanelsTopLeftIcon,
        flags: [
          "funnels",
          "websites",
          "stores",
          "webinars",
          "analytics",
          "blogs",
          "wordpress",
          "clientPortal",
          "forms",
          "surveys",
          "quizzes",
          "chatWidget",
          "qrCodes",
        ],
        isActive: (pathname) =>
          pathname === routes.sites || pathname.startsWith(`${routes.sites}/`),
      },
    ],
  },
  {
    labelKey: "automation",
    items: [
      {
        titleKey: "workflows",
        href: routes.workflows,
        icon: WorkflowIcon,
        flag: "workflows",
        isActive: (pathname) =>
          pathname === routes.workflows ||
          pathname.startsWith(`${routes.workflows}/`),
      },
      {
        titleKey: "aiAgent",
        href: routes.agent,
        icon: BotIcon,
        flag: "agent",
        isActive: (pathname) => pathname === routes.agent,
      },
      {
        titleKey: "knowledgeBase",
        href: routes.knowledge,
        icon: BookOpenIcon,
        flag: "knowledge",
        isActive: (pathname) => pathname === routes.knowledge,
      },
      {
        titleKey: "channels",
        href: routes.channels,
        icon: MessageCircleMoreIcon,
        flag: "inbox",
        isActive: (pathname) => pathname === routes.channels,
      },
    ],
  },
  {
    labelKey: "manage",
    items: [
      {
        titleKey: "reports",
        href: routes.reports,
        icon: BarChart3Icon,
        flag: "reports",
        isActive: (pathname) =>
          pathname === routes.reports ||
          pathname.startsWith(`${routes.reports}/`),
      },
      {
        titleKey: "mediaStorage",
        href: routes.mediaStorage,
        icon: ImagesIcon,
        flag: "mediaStorage",
        isActive: (pathname) => pathname === routes.mediaStorage,
      },
      {
        titleKey: "settings",
        href: routes.settingsTags,
        icon: SettingsIcon,
        isActive: (pathname) =>
          pathname === routes.settingsTags ||
          pathname.startsWith(`${routes.settings}/`),
      },
      {
        titleKey: "auditLogs",
        href: AUDIT_LOG_ROUTE,
        icon: ClockIcon,
        flag: "auditLogs",
        // Mirrors the page's server-side gate (requireCapability), so the
        // link never points somewhere the session can't open.
        capability: "settings.manage",
        isActive: (pathname) => pathname === AUDIT_LOG_ROUTE,
      },
      {
        titleKey: "superadmin",
        href: routes.superadmin,
        icon: ShieldCheckIcon,
        visibility: "superadmin",
        isActive: (pathname) => pathname.startsWith(routes.superadmin),
      },
    ],
  },
];

export function NavMain() {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("nav");
  const { state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const section = [routes.sites, routes.marketing, routes.settings].find(
      (href) => pathname.startsWith(href),
    );
    if (!section) return;
    const sectionHref =
      section === routes.settings ? routes.settingsTags : section;
    const frame = requestAnimationFrame(() => {
      document
        .querySelector(`[data-nav-section="${sectionHref}"]`)
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  // Hydrated by the dashboard layout, so items render in their final state.
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const { data: unread } = useQuery(
    orpc.notifications.unreadCount.queryOptions(),
  );
  const unreadCount = unread?.count ?? 0;

  function visibleToViewer(item: NavItem): boolean {
    if (
      item.capability &&
      !current.isSuperadmin &&
      !current.capabilities.includes(item.capability)
    ) {
      return false;
    }
    switch (item.visibility) {
      case undefined:
        return true;
      case "agency":
        return current.agency !== null;
      case "superadmin":
        return current.isSuperadmin;
      default: {
        const unhandled: never = item.visibility;
        return unhandled;
      }
    }
  }

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.flag || isLocationFeatureEnabled(features, item.flag)) &&
          (!item.flags ||
            item.flags.some((flag) =>
              isLocationFeatureEnabled(features, flag),
            )) &&
          visibleToViewer(item),
      ),
    }))
    .filter((group) => group.items.length > 0);

  function subLinks(item: NavItem): SubLink[] {
    if (item.href === routes.sites) {
      return SITE_AREAS.filter((area) =>
        isLocationFeatureEnabled(features, area.flag),
      ).map((area) => ({
        key: area.kind,
        label: t(`siteArea.${area.kind}`),
        href: sitesAreaRoute(area.slug),
      }));
    }
    if (item.href === routes.marketing) {
      return MARKETING_AREAS.filter((area) =>
        isLocationFeatureEnabled(features, area.flag),
      ).map((area) => ({
        key: area.slug,
        label: t(`marketingArea.${area.slug}`),
        href: marketingAreaRoute(area.slug),
      }));
    }
    if (item.href === routes.settings || item.href === routes.settingsTags) {
      return [
        ...workspaceSettingsGroups.flatMap((group) =>
          group.sections.map((section) => ({
            key: section.slug,
            label: t(`settingsSection.${section.slug}`),
            href: settingsSectionRoute(section.slug),
            group: t("otherSettings"),
          })),
        ),
        ...(isLocationFeatureEnabled(features, "reports")
          ? [
              {
                key: "reports",
                label: t("reports"),
                href: routes.reports,
                group: t("otherSettings"),
                matches: (pathname: string) =>
                  pathname === routes.reports ||
                  pathname.startsWith(`${routes.reports}/`),
              },
            ]
          : []),
      ];
    }
    return [];
  }

  return (
    <>
      {visibleGroups.map((group) => (
        <SidebarGroup
          key={group.labelKey}
          className="group-data-[collapsible=icon]:px-0"
        >
          <SidebarGroupLabel>{t(group.labelKey)}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1.5 group-data-[collapsible=icon]:items-center">
              {group.items.map((item) => {
                const active = item.isActive(pathname);
                const title = t(item.titleKey);
                const href =
                  item.href === routes.sites
                    ? sitesLandingRoute(features)
                    : item.href === routes.marketing
                      ? marketingLandingRoute(features)
                      : item.href;
                const links = subLinks(item);
                const collapsible = links.length > 0;
                const expanded = !collapsible
                  ? true
                  : (openSections[item.href] ?? active);
                const buttonClass =
                  "h-10 gap-3 px-3 text-sm group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0! group-data-[collapsible=icon]:focus-visible:ring-inset data-active:bg-brand/10 group-data-[collapsible=icon]:[&_[data-nav-label]]:sr-only [&_svg]:size-5 data-active:[&_svg]:text-brand";
                if (collapsed && collapsible) {
                  return (
                    <SidebarMenuItem
                      key={item.href}
                      data-nav-section={item.href}
                    >
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger
                          aria-label={title}
                          title={title}
                          render={
                            <SidebarMenuButton
                              type="button"
                              isActive={active}
                              className={cn(
                                buttonClass,
                                "relative data-popup-open:bg-sidebar-accent",
                              )}
                            />
                          }
                        >
                          <item.icon aria-hidden />
                          <ChevronRightIcon
                            aria-hidden
                            className="absolute end-0.5 bottom-0.5 size-3! text-muted-foreground rtl:rotate-180"
                          />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          side="inline-end"
                          sideOffset={8}
                          className="w-56 overscroll-y-contain p-1.5"
                        >
                          <DropdownMenuGroup>
                            <DropdownMenuLabel className="px-2 py-2">
                              {title}
                            </DropdownMenuLabel>
                            {links.map((link) => {
                              const subActive =
                                link.matches?.(pathname) ??
                                pathname === link.href;
                              return (
                                <DropdownMenuItem
                                  key={link.key}
                                  className="min-h-9 cursor-pointer px-2 aria-[current=page]:bg-brand/10"
                                  render={
                                    <Link
                                      href={localizedHref(link.href, locale)}
                                      aria-current={
                                        subActive ? "page" : undefined
                                      }
                                    />
                                  }
                                >
                                  {link.label}
                                </DropdownMenuItem>
                              );
                            })}
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </SidebarMenuItem>
                  );
                }
                return (
                  <SidebarMenuItem key={item.href} data-nav-section={item.href}>
                    <SidebarMenuButton
                      tooltip={title}
                      isActive={active}
                      className={buttonClass}
                      aria-expanded={collapsible ? expanded : undefined}
                      render={
                        collapsible ? undefined : (
                          <Link
                            href={localizedHref(href, locale)}
                            aria-current={active ? "page" : undefined}
                          />
                        )
                      }
                      onClick={
                        collapsible
                          ? () =>
                              setOpenSections((current) => ({
                                ...current,
                                [item.href]: !(current[item.href] ?? active),
                              }))
                          : undefined
                      }
                    >
                      <item.icon />
                      <span data-nav-label>{title}</span>
                      {item.showUnreadCount && unreadCount > 0 ? (
                        <Badge className="ms-auto px-1.5 tabular-nums group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-end-0.5 group-data-[collapsible=icon]:-top-0.5 group-data-[collapsible=icon]:ms-0">
                          {unreadCount}
                        </Badge>
                      ) : null}
                    </SidebarMenuButton>
                    {collapsible ? (
                      <SidebarMenuAction
                        aria-label={t(
                          expanded ? "collapseSection" : "expandSection",
                          { title },
                        )}
                        aria-expanded={expanded}
                        onClick={() =>
                          setOpenSections((current) => ({
                            ...current,
                            [item.href]: !expanded,
                          }))
                        }
                      >
                        <ChevronRightIcon
                          className={cn(
                            "transition-transform motion-reduce:transition-none",
                            expanded && "rotate-90",
                          )}
                        />
                      </SidebarMenuAction>
                    ) : null}
                    {collapsible && expanded ? (
                      <SidebarMenuSub>
                        {links.map((link) => {
                          const subActive = link.matches
                            ? link.matches(pathname)
                            : pathname === link.href;
                          return (
                            <SidebarMenuSubItem key={link.key}>
                              <SidebarMenuSubButton
                                isActive={subActive}
                                render={
                                  <Link
                                    href={localizedHref(link.href, locale)}
                                    aria-current={
                                      subActive ? "page" : undefined
                                    }
                                  />
                                }
                              >
                                <span>{link.label}</span>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          );
                        })}
                      </SidebarMenuSub>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}
