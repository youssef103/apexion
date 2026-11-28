import "server-only";

import type { FeatureFlagId } from "@systemcraft/shared";
import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

/**
 * Redirects to the dashboard home when the workspace has this feature switched
 * off. Call it before a page's own prefetches, so a flagged-off page redirects
 * without waiting on its data.
 */
export async function requireFeature(flag: FeatureFlagId): Promise<void> {
  const queryClient = getQueryClient();
  const features = await queryClient.fetchQuery(
    orpcServer.features.get.queryOptions(),
  );
  if (!features[flag]) {
    redirect(routes.dashboard);
  }
}
