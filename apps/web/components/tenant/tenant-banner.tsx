"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";
import { usePathname } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { orpc } from "@/lib/orpc/client";

/** Shown whenever an owner or superadmin is acting through a tenant session. */
export function TenantBanner() {
  const t = useTranslations("common");
  const tb = useTranslations("dashboard");
  const pathname = usePathname();
  const { data: session } = useSuspenseQuery(
    orpc.tenant.getSession.queryOptions(),
  );
  const [dismissed, setDismissed] = useState(false);

  if (!session || dismissed || pathname.startsWith(routes.agency)) {
    return null;
  }

  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm sm:px-6">
        <p className="min-w-0 flex-1 text-balance">
          {tb("tenantBanner.message", {
            actor: session.actorName,
            tenant:
              session.workspaceName ??
              session.agencyName ??
              tb("tenantBanner.unknown"),
            from:
              session.agencyName && session.workspaceName
                ? tb("tenantBanner.from", { agency: session.agencyName })
                : "",
          })}
        </p>
        <Button size="sm" variant="outline" onClick={() => setDismissed(true)}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}
