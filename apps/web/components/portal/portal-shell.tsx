"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/portal", key: "dashboard" },
  { href: "/portal/files", key: "files" },
  { href: "/portal/appointments", key: "appointments" },
  { href: "/portal/settings", key: "settings" },
] as const;

/** Header, navigation and the main landmark for every portal page. */
export function PortalShell({
  name,
  email,
  children,
}: {
  name: string;
  email: string;
  children: ReactNode;
}) {
  const t = useTranslations("sites");
  const tA11y = useTranslations("a11y");
  const pathname = usePathname();
  return (
    <>
      <a
        href="#portal-main"
        className="sr-only rounded-md bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50 focus:ring-3 focus:ring-ring/50"
      >
        {t("portal.visitor.skipToContent")}
      </a>
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 py-4 sm:px-6">
          <div className="me-auto min-w-0">
            <p className="truncate font-display text-lg tracking-[-0.03em]">
              {name || t("portal.visitor.defaultName")}
            </p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
          <nav
            aria-label={tA11y("clientPortal")}
            className="flex flex-wrap items-center gap-1"
          >
            {LINKS.map((link) => {
              const active =
                link.href === "/portal"
                  ? pathname === "/portal"
                  : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                    active
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {t(`portal.visitor.nav.${link.key}`)}
                </Link>
              );
            })}
            {/* A plain anchor: a prefetched link here would sign the visitor out. */}
            <a
              href="/portal/signout"
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
            >
              {t("portal.visitor.signOut")}
            </a>
          </nav>
        </div>
      </header>
      <main
        id="portal-main"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 outline-none sm:px-6"
      >
        {children}
      </main>
    </>
  );
}
