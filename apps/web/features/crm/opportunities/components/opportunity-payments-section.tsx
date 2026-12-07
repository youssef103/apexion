"use client";
import { useTranslations } from "next-intl";

import { ReceiptIcon } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";

/** Payments have no model in v1: this stays a read-only placeholder. */
export function OpportunityPaymentsSection() {
  const t = useTranslations("crm");
  return (
    <section aria-label={t("payments")} className="p-4">
      <Empty className="border-foreground/10 bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ReceiptIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("noPaymentsYet")}</EmptyTitle>
          <EmptyDescription>
            {t("paymentsArenTAvailableForOpportunitiesInThisWorkspace")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </section>
  );
}
