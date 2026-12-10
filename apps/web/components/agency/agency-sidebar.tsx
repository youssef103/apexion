"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import {
  ChevronDownIcon,
  HouseIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@systemcraft/design-system/components";
import { NavUser } from "@/components/dashboard/nav-user";
import { LocationSwitcher } from "@/components/tenant/location-switcher";
import { localizedHref } from "@/i18n/links";
import { usePathname } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { agencySettingsSectionRoute, type Route, routes } from "@/lib/routes";
import {
  agencySectionCapability,
  agencySectionFeature,
  agencySettingsGroups,
  agencySettingsSlugs,
} from "@/lib/settings/sections";
import { cn } from "@/lib/utils";

const settingsHref = agencySettingsSectionRoute("company");

type AgencyLink = {
  href: Route;
  labelKey: string;
  icon: typeof HouseIcon;
};

const links: readonly AgencyLink[] = [
  { href: routes.agency, labelKey: "overview", icon: HouseIcon },
  { href: settingsHref, labelKey: "settings", icon: SettingsIcon },
  { href: routes.agencyPermissions, labelKey: "roles", icon: UsersIcon },
];

export function AgencySidebar(props: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("nav");
  const [settingsOpen, setSettingsOpen] = useState(() =>
    pathname.startsWith(routes.agencySettings),
  );
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );

  const { data: features } = useQuery(orpc.features.get.queryOptions());

  const canSee = (slug: string): boolean => {
    const capability = agencySectionCapability(slug);
    const feature = agencySectionFeature(slug);
    if (feature && features && !isLocationFeatureEnabled(features, feature)) return false;
    return (
      current.isSuperadmin ||
      (capability !== null && current.capabilities.includes(capability))
    );
  };
  const canSeeSettings =
    current.isSuperadmin || agencySettingsSlugs.some(canSee);

  const settingsGroups = agencySettingsGroups
    .map((group) => ({
      ...group,
      sections: group.sections.filter((section) => canSee(section.slug)),
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <Sidebar collapsible="icon" role="complementary" {...props}>
      <SidebarHeader className="group-data-[collapsible=icon]:px-1">
        <LocationSwitcher variant="sidebar" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t("agency")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {links.map((link) => {
                if (link.href === settingsHref && !canSeeSettings) return null;
                const isSettings = link.href === settingsHref;
                const active = isSettings
                  ? pathname.startsWith(routes.agencySettings)
                  : pathname === link.href;
                return (
                  <SidebarMenuItem key={link.href}>
                    <SidebarMenuButton
                      tooltip={t(link.labelKey)}
                      isActive={active}
                      onClick={
                        isSettings
                          ? () => setSettingsOpen(!settingsOpen)
                          : undefined
                      }
                      render={
                        isSettings ? undefined : (
                          <Link href={localizedHref(link.href, locale)} />
                        )
                      }
                    >
                      <link.icon className="size-4 shrink-0" />
                      <span>{t(link.labelKey)}</span>
                      {isSettings ? (
                        <ChevronDownIcon
                          className={cn(
                            "ms-auto size-3.5 shrink-0 transition-transform",
                            settingsOpen && "rotate-180",
                          )}
                          aria-hidden
                        />
                      ) : null}
                    </SidebarMenuButton>
                    {isSettings && settingsOpen ? (
                      <SidebarMenuSub>
                        {settingsGroups.map((group) => (
                          <SidebarMenuSubItem key={group.key} className="list-none">
                            <p className="px-2 py-1 text-xs text-muted-foreground">
                              {t(`agencySettingsGroup.${group.key}`)}
                            </p>
                            <ul className="flex flex-col gap-1">
                              {group.sections.map((section) => {
                                const href = agencySettingsSectionRoute(
                                  section.slug,
                                );
                                const sectionActive = pathname === href;
                                return (
                                  <li key={section.slug}>
                                    <SidebarMenuSubButton
                                      isActive={sectionActive}
                                      render={
                                        <Link
                                          href={localizedHref(href, locale)}
                                        />
                                      }
                                    >
                                      <span className="truncate">
                                        {t(
                                          `agencySettingsSection.${section.slug}`,
                                        )}
                                      </span>
                                    </SidebarMenuSubButton>
                                  </li>
                                );
                              })}
                            </ul>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
