"use client";

import { Card } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { SectionCard, sitesPressClass } from "../sites-ui";
import { StoreSettings } from "./store-settings";
import { WebinarSettings } from "./webinar-settings";

/** Settings for kinds that are edited as a single card (stores, webinars, scaffolds). */
export function KindSettings({
  document,
  onChange,
  objectName,
  formsEnabled,
}: {
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
  objectName: string;
  formsEnabled: boolean;
}) {
  const t = useTranslations("sites");
  if (document.kind === "stores") {
    return <StoreSettings document={document} onChange={onChange} />;
  }
  if (document.kind === "webinars") {
    return (
      <WebinarSettings
        document={document}
        onChange={onChange}
        objectName={objectName}
        formsEnabled={formsEnabled}
      />
    );
  }
  if (
    document.kind === "wordpress" ||
    document.kind === "analytics" ||
    document.kind === "chatWidget"
  ) {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("common.settings")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("kind.scaffoldNote")}</p>
      </Card>
    );
  }
  return null;
}

/** Theme picker for forms and surveys. */
export function StylesPanel({
  area,
  document,
  onChange,
}: {
  area: SiteKind;
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  if (!("styles" in document)) return null;
  return (
    <SectionCard
      title={t("settings.stylesTitle")}
      description={
        area === "forms" || area === "surveys"
          ? t("settings.stylesFormDescription")
          : t("settings.stylesBuilderDescription")
      }
    >
      <div role="group" aria-label={t("settings.stylesTitle")} className="flex flex-wrap gap-2">
        {(["default", "minimal", "bold"] as const).map((theme) => (
          <button
            key={theme}
            type="button"
            aria-pressed={document.styles.theme === theme}
            className={cn(
              sitesPressClass,
              "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/10",
              document.styles.theme === theme
                ? "bg-primary/10 text-foreground ring-primary/40"
                : "bg-muted/40 text-muted-foreground hover:text-foreground",
            )}
            onClick={() =>
              onChange({ ...document, styles: { ...document.styles, theme } })
            }
          >
            {t(`settings.theme.${theme}`)}
          </button>
        ))}
      </div>
    </SectionCard>
  );
}
