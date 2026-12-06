"use client";

import { Badge } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";

const KNOWN = new Set(["pending", "confirmed", "cancelled"]);

/** Appointment status in the portal's language; unknown values show as-is. */
export function AppointmentStatus({ status }: { status: string }) {
  const t = useTranslations("sites");
  return (
    <Badge variant={status === "confirmed" ? "secondary" : "outline"}>
      {KNOWN.has(status) ? t(`portal.visitor.status.${status}`) : status}
    </Badge>
  );
}
