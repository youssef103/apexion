import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { redirect } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { PortalShell } from "@/components/portal/portal-shell";
import { Providers } from "@/components/providers";
import { isRtl } from "@/i18n/locales";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { loadPortalMessages } from "@/lib/sites/portal-messages";
import {
  isPortalSessionError,
  portalLanguage,
  safeBrandColor,
} from "@/lib/sites/portal-ui";

export default async function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const queryClient = getQueryClient();
  let session;
  try {
    session = await queryClient.fetchQuery(orpcServer.portal.me.queryOptions());
  } catch (error) {
    // Only a dead session means "expired"; an outage must not read as one.
    redirect(
      isPortalSessionError(error)
        ? "/portal-expired"
        : "/portal-expired?reason=unavailable",
    );
  }

  // The branding record is free-form on the server: only a hex colour may
  // reach the style attribute.
  const brand = safeBrandColor(session.branding?.color);
  const language = portalLanguage(session.language);

  const shell = (
    <div
      className="flex min-h-dvh flex-col bg-muted/20"
      style={brand ? ({ "--brand": brand } as CSSProperties) : undefined}
      {...(language
        ? { lang: language, dir: isRtl(language) ? "rtl" : "ltr" }
        : {})}
    >
      <PortalShell name={session.branding?.name ?? ""} email={session.email}>
        {children}
      </PortalShell>
    </div>
  );

  return (
    <Providers>
      <HydrationBoundary state={dehydrate(queryClient)}>
        {language ? (
          <NextIntlClientProvider
            locale={language}
            messages={await loadPortalMessages(language)}
          >
            {shell}
          </NextIntlClientProvider>
        ) : (
          shell
        )}
      </HydrationBoundary>
    </Providers>
  );
}
