"use client";

import { useEffect } from "react";
import { Button } from "@systemcraft/design-system/components";

export function DashboardPrintButton({
  autoPrint,
  label,
}: {
  autoPrint: boolean;
  label: string;
}) {
  useEffect(() => {
    if (!autoPrint) return;
    const frame = requestAnimationFrame(() => window.print());
    return () => cancelAnimationFrame(frame);
  }, [autoPrint]);

  return (
    <>
      <style>{`@media print {
        body :not([data-dashboard-report], [data-dashboard-report] *, :has([data-dashboard-report])) { display: none !important; }
        body :has([data-dashboard-report]) { display: block !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; }
        [data-dashboard-report] { width: 100%; }
      }`}</style>
      <Button
        type="button"
        className="print:hidden"
        onClick={() => window.print()}
      >
        {label}
      </Button>
    </>
  );
}
