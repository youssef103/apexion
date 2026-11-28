"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SaveStatus } from "./save-status";
import type { WidgetSettingsAutosave } from "./use-widget-settings-autosave";

export function PageHeader({
  autosave,
  widgetSelector,
}: {
  autosave: WidgetSettingsAutosave;
  widgetSelector: ReactNode;
}) {
  const t = useTranslations("widget");
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="flex max-w-xl flex-col gap-1.5">
        <h1 className="font-display text-3xl tracking-[-0.04em]">
          {t("settings.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("settings.description")}
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <SaveStatus autosave={autosave} />
        {widgetSelector}
      </div>
    </div>
  );
}
