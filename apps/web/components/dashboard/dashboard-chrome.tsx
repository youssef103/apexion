"use client";

import { usePathname } from "@/i18n/navigation";
import type { CSSProperties, ReactNode } from "react";
import {
  SidebarInset,
  SidebarProvider,
} from "@systemcraft/design-system/components";

/**
 * The workflow builder is a full-width editor: the dashboard sidebar and site
 * header are hidden there, but every other dashboard page keeps them. The
 * server passes the already-rendered sidebar/header through as slots.
 */
export function DashboardChrome({
  defaultOpen,
  style,
  sidebar,
  header,
  children,
}: {
  defaultOpen: boolean;
  style?: CSSProperties;
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isBuilder =
    pathname.startsWith("/dashboard/workflows/") &&
    pathname !== "/dashboard/workflows" &&
    pathname !== "/dashboard/workflows/overview" &&
    pathname !== "/dashboard/workflows/settings";

  if (isBuilder) {
    return (
      <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden">
        {children}
      </div>
    );
  }

  return (
    <SidebarProvider defaultOpen={defaultOpen} style={style}>
      {sidebar}
      <SidebarInset className="isolate overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 rounded-t-xl bg-linear-to-b from-brand/[0.07] to-transparent"
        />
        {header}
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
