import type { ComponentProps } from "react";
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
  return (
    <Sidebar
      collapsible="icon"
      role="complementary"
      aria-label="Workspace sidebar"
      {...props}
    >
      <SidebarHeader className="group-data-[collapsible=icon]:px-1">
        <LocationSwitcher variant="sidebar" />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Workspace navigation">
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
