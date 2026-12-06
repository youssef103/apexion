"use client";

import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { Button, Card } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { isPortalSessionError } from "@/lib/sites/portal-ui";

/** Portal data failed to load. A dead session sends the visitor to sign-in help. */
export default function PortalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const t = useTranslations("sites");
  const expired = isPortalSessionError(error);
  // Suspense queries keep their cached error until the boundary is reset, so a
  // bare retry() would re-throw the same failure without refetching.
  const { reset } = useQueryErrorResetBoundary();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Card className="mx-auto max-w-md p-6 text-center" role="alert">
      <h1 className="font-display text-xl tracking-[-0.03em]">
        {expired
          ? t("portal.visitor.expired.expired.title")
          : t("portal.visitor.error.title")}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {expired
          ? t("portal.visitor.expired.expired.description")
          : t("portal.visitor.error.description")}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        {expired ? (
          <Button render={<a href="/portal-expired" />} nativeButton={false}>
            {t("portal.visitor.expired.next")}
          </Button>
        ) : (
          <Button
            onClick={() => {
              reset();
              retry();
            }}
          >
            {t("common.tryAgain")}
          </Button>
        )}
      </div>
    </Card>
  );
}
