import "server-only";

import type { Capability } from "@systemcraft/shared";
import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";
import { requireViewer } from "@/platform/auth/viewer";

/**
 * Redirects to the dashboard home when the viewer lacks this capability.
 * Superadmins pass unconditionally, matching the agency settings checks.
 */
export async function requireCapability(capability: Capability): Promise<void> {
  const viewer = await requireViewer(["ready"]);
  const current = viewer.current;
  if (current.isSuperadmin) return;
  if (!current.capabilities.includes(capability)) {
    redirect(routes.dashboard);
  }
}
