import { getTranslations } from "next-intl/server";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

const links = [
  { href: "/portal", label: "Dashboard" },
  { href: "/portal/files", label: "Files" },
  { href: "/portal/appointments", label: "Appointments" },
  { href: "/portal/settings", label: "Settings" },
];

export default async function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const tA11y = await getTranslations("a11y");
  const queryClient = getQueryClient();
  let session;
  try {
    session = await queryClient.fetchQuery(orpcServer.portal.me.queryOptions());
  } catch {
    redirect("/portal-expired");
  }

  const brand = session.branding?.color;
  return (
    <Providers>
      <HydrationBoundary state={dehydrate(queryClient)}>
        <div
          className="flex min-h-dvh flex-col bg-muted/20"
          style={
            brand ? ({ "--brand": brand } as React.CSSProperties) : undefined
          }
        >
          <header className="border-b bg-background">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 py-4 sm:px-6">
              <div className="mr-auto">
                <p className="font-display text-lg tracking-[-0.03em]">
                  {session.branding?.name || "Client portal"}
                </p>
                <p className="text-xs text-muted-foreground">{session.email}</p>
              </div>
              <nav
                aria-label={tA11y("clientPortal")}
                className="flex flex-wrap gap-1"
              >
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
            {children}
          </main>
        </div>
      </HydrationBoundary>
    </Providers>
  );
}
