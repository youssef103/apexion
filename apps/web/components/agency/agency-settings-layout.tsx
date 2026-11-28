"use client";

import type { ReactNode } from "react";

/** The section links live in AgencySidebar; this only holds the page content. */
export function AgencySettingsLayout({ children }: { children: ReactNode }) {
  return <div className="min-w-0 flex-1">{children}</div>;
}
