"use client";

import { ReportsErrorState } from "@/components/reports/reports-error-state";

/** Reports-wide error boundary: failures stay inside the reports area. */
export default function ReportsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <ReportsErrorState error={error} retry={retry} />;
}
