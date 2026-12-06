import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button, Card } from "@systemcraft/design-system/components";

import { LogoMark } from "@/components/brand/logo-mark";
import { parsePortalExpiredReason } from "@/lib/sites/portal-ui";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * Landing page when a portal link is invalid, the session ended, or the
 * portal could not be reached. `?reason=` picks the wording.
 */
export default async function PortalExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [t, params] = await Promise.all([
    getTranslations("sites"),
    searchParams,
  ]);
  const reason = parsePortalExpiredReason(params.reason);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/20 px-4">
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <div className="flex items-center gap-2">
          <span
            className="flex size-8 items-center justify-center rounded-lg bg-foreground text-background [--logo-dots:var(--background)]"
            aria-hidden="true"
          >
            <LogoMark className="size-5" />
          </span>
          <span className="font-display text-lg tracking-[-0.02em]">
            systemcraft
          </span>
        </div>
        <Card className="w-full p-6 text-center">
          <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
            {t(`portal.visitor.expired.${reason}.title`)}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t(`portal.visitor.expired.${reason}.description`)}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {reason === "unavailable" || reason === "claimFailed" ? (
              <Button
                render={
                  <a
                    href={
                      reason === "claimFailed"
                        ? "/portal/claim?retry=1"
                        : "/portal"
                    }
                  />
                }
                nativeButton={false}
              >
                {t("portal.visitor.expired.retry")}
              </Button>
            ) : null}
            <Button
              variant={
                reason === "unavailable" || reason === "claimFailed"
                  ? "outline"
                  : "default"
              }
              render={<Link href="/" />}
              nativeButton={false}
            >
              {t("portal.visitor.expired.home")}
            </Button>
          </div>
        </Card>
      </div>
    </main>
  );
}
