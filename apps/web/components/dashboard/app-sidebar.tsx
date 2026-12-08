"use client";

import type { ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { LocationSwitcher } from "@/components/tenant/location-switcher";
import { NavMain } from "@/components/dashboard/nav-main";
import { NavUser } from "@/components/dashboard/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@systemcraft/design-system/components";

export function AppSidebar(props: ComponentProps<typeof Sidebar>) {
  const t = useTranslations("nav");
  return (
    <Sidebar
      collapsible="icon"
      role="complementary"
      aria-label={t("workspace")}
      {...props}
    >
      <SidebarHeader className="group-data-[collapsible=icon]:px-1">
        <LocationSwitcher variant="sidebar" />
      </SidebarHeader>
      <SidebarContent className="overscroll-y-contain group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label={t("navigation")}>
          <NavMain />
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
