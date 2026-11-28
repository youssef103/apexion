"use client";

import { useTranslations } from "next-intl";
import { ReportsErrorState } from "@/components/reports/reports-error-state";

/** Saved-reports list error boundary. */
export default function CustomReportsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations("reports");
  return (
    <ReportsErrorState
      error={error}
      retry={retry}
      context={t("common.savedReports")}
    />
  );
}
