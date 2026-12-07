"use client";

import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Button } from "@systemcraft/design-system/components";
import { reportsTabRoute } from "@/lib/routes";

const LIST_ROUTE = reportsTabRoute("custom-reports");

function isNotFound(error: Error): boolean {
  const code = (error as Error & { code?: unknown }).code;
  if (code === "NOT_FOUND") return true;
  return /not found|doesn'?t exist/i.test(error.message);
}

/** Error fallback shared by the reports route segments. */
export function ReportsErrorState({
  error,
  retry,
  context,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  context?: string;
}) {
  const t = useTranslations("reports");
  const resolvedContext = context ?? t("layout.heading");
  if (isNotFound(error)) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("errors.notFound")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("errors.notFoundDescription")}
        </p>
        <Button render={<Link href={LIST_ROUTE} />} nativeButton={false}>
          {t("errors.backToReports")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16">
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        {t("icu.notFoundContext", { context: resolvedContext })}
      </h1>
      <p className="text-sm text-muted-foreground">
        {error.message || t("common.somethingWentWrongShort")}
      </p>
      <Button onClick={retry}>{t("common.tryAgain")}</Button>
    </div>
  );
}
