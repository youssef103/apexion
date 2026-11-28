import { MarketingShell } from "@/components/marketing/marketing-shell";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import type { ReactNode } from "react";

export default async function MarketingLayout({
  children,
}: {
  children: ReactNode;
}) {
  // The shell reads features through the hydrated dashboard query.
  await getQueryClient().fetchQuery(orpcServer.features.get.queryOptions());
  return <MarketingShell>{children}</MarketingShell>;
}
