"use client";

import { Badge } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { SiteKind } from "@systemcraft/shared";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { EmptyState, SectionCard } from "../sites-ui";

const STORE_STEPS = [
  "storeStep1",
  "storeStep2",
  "storeStep3",
  "storeStep4",
  "storeStep5",
  "storeStep6",
] as const;

/** Area-specific furniture that isn't part of the generic list. */
export function AreaExtras({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");

  if (kind === "stores") {
    return (
      <SectionCard
        title={t("extras.storeSetupTitle")}
        description={t("extras.storeSetupDescription")}
      >
        <ol className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {STORE_STEPS.map((key, index) => (
            <li
              key={key}
              className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2.5 ring-1 ring-foreground/5"
            >
              <span
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-medium tabular-nums"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              {t(`extras.${key}`)}
            </li>
          ))}
        </ol>
      </SectionCard>
    );
  }

  if (kind === "qrCodes") {
    return (
      <SectionCard
        title={t("extras.qrInsightsTitle")}
        description={t("extras.qrInsightsDescription")}
      >
        <ul className="flex flex-wrap gap-2" aria-label={t("extras.qrTypes")}>
          <li>
            <Badge variant="secondary">URL</Badge>
          </li>
          <li>
            <Badge variant="secondary">{t("qr.typeCall")}</Badge>
          </li>
          <li>
            <Badge variant="secondary">{t("qr.emailAddress")}</Badge>
          </li>
          <li>
            <Badge variant="secondary">vCard</Badge>
          </li>
          <li>
            <Badge variant="secondary">{t("extras.fifteenMore")}</Badge>
          </li>
        </ul>
      </SectionCard>
    );
  }

  if (kind === "wordpress") {
    return (
      <SectionCard
        title={t("extras.wordpressTitle")}
        description={t("extras.wordpressDescription")}
      >
        <div className="flex flex-col items-center pt-10">
          <ProviderLogo provider="wordpress" size={36} />
          <EmptyState title={t("extras.wordpressEmpty")} />
        </div>
      </SectionCard>
    );
  }

  if (kind === "quizzes") {
    return (
      <SectionCard
        title={t("extras.quizTitle")}
        description={t("extras.quizDescription")}
      >
        <p className="text-sm text-muted-foreground">{t("extras.quizHint")}</p>
      </SectionCard>
    );
  }

  return null;
}
