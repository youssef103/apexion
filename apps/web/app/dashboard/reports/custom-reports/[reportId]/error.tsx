"use client";

import { useTranslations } from "next-intl";
import { ReportsErrorState } from "@/components/reports/reports-error-state";

/** Report builder error boundary, including missing reports. */
export default function ReportBuilderError({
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
      context={t("common.reportBuilder")}
    />
  );
}
