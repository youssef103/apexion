"use client";

import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";

/** Sites-wide error boundary: query failures stay inside the area. */
export default function SitesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("sites");
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16">
      <h1 className="font-display text-2xl tracking-[-0.04em]">
        {t("error.title")}
      </h1>
      <p className="text-sm text-muted-foreground">
        {error.message || t("error.fallback")}
      </p>
      <Button onClick={reset}>{t("common.tryAgain")}</Button>
    </div>
  );
}
