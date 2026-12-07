import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safe } from "@orpc/client";
import { PermissionDenied } from "@/components/agency/permission-denied";
import { PlatformOverview } from "@/components/platform/platform-overview";
import { TenantBanner } from "@/components/tenant/tenant-banner";
import { auth } from "@/platform/auth/server";
import { orpcServer, serverClient } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { routes, verifyEmailRoute } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Platform · systemcraft",
};

export const dynamic = "force-dynamic";

/** Platform surface: gates on the DB superadmin flag, with no workspace needed. */
export default async function SuperadminPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) redirect(routes.signIn);
  if (!session.user.emailVerified) {
    redirect(verifyEmailRoute(session.user.email));
  }

  const [error, current] = await safe(serverClient.platform.getCurrent());
  if (error || !current) {
    return (
      <PermissionDenied description="Platform administration is available to superadmins only." />
    );
  }

  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.platform.listAgencies.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.platform.listWorkspaces.queryOptions(),
    ),
    queryClient.prefetchQuery(orpcServer.tenant.getSession.queryOptions()),
  ]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-12">
      <TenantBanner />
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        Platform overview
      </h1>
      <p className="text-sm text-muted-foreground">
        Signed in as {current.email}. Enter an agency or a location to work
        inside it. Every session is recorded in the audit log.
      </p>
      <HydrationBoundary state={dehydrate(queryClient)}>
        <PlatformOverview />
      </HydrationBoundary>
    </div>
  );
}
