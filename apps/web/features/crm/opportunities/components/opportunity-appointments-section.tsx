"use client";
import { useTranslations } from "next-intl";

import { CalendarPlusIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import { routes } from "@/lib/routes";

/**
 * Appointments are booked from the widget and managed on the Appointments
 * page. An opportunity has no appointment association in v1, so this section
 * is an honest empty state with a way to get to the real UI.
 */
export function OpportunityAppointmentsSection() {
  const t = useTranslations("crm");
  return (
    <section aria-label={t("appointments")} className="p-4">
      <Empty className="border-foreground/10 bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarPlusIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("noAppointmentsYet")}</EmptyTitle>
          <EmptyDescription>
            {t("appointmentsArenTLinkedToOpportunitiesYetBookingsFromThe")}
          </EmptyDescription>
        </EmptyHeader>
        <Button
          nativeButton={false}
          render={<Link href={routes.appointments} />}
        >
          {t("newAppointment")}
        </Button>
      </Empty>
    </section>
  );
}
