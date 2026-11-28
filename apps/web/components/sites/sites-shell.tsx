"use client";

import type { ReactNode } from "react";

/** Shared Sites chrome. Navigation and breadcrumbs live in the dashboard
 * sidebar/header, so this only owns the content slot. */
export function SitesShell({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;
}
