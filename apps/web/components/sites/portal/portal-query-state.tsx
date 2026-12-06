"use client";

import { Button } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";

/**
 * Inline loading and error states for the owner panel's lists. They replace
 * suspense so a slow or failed fetch never unmounts the surrounding editor
 * (and with it the unsaved draft).
 */
export function PortalQueryLoading() {
  const t = useTranslations("sites");
  return (
    <p
      className="rounded-md border p-4 text-sm text-muted-foreground"
      role="status"
    >
      {t("portal.loading")}
    </p>
  );
}

export function PortalQueryError({
  onRetry,
  retrying,
}: {
  onRetry: () => void;
  retrying: boolean;
}) {
  const t = useTranslations("sites");
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 p-4 text-sm"
      role="alert"
    >
      <p className="me-auto text-destructive">{t("portal.loadFailed")}</p>
      <Button size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}
