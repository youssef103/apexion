"use client";

import { ListChecksIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller } from "react-hook-form";
import { Switch } from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { CALENDAR_WIDGET_FEATURE_KEYS } from "../../lib/form";
import type { CalendarWidgetForm } from "./form";

export function FeaturesSection({ form }: { form: CalendarWidgetForm }) {
  const t = useTranslations("calendarWidgets");

  return (
    <SettingsSection
      id="features"
      icon={<ListChecksIcon />}
      title={t("settings.features.title")}
      description={t("settings.features.description")}
    >
      {CALENDAR_WIDGET_FEATURE_KEYS.map((key) => (
        <SettingsRow
          key={key}
          label={t(`settings.features.${key}`)}
          description={t(`settings.features.${key}Hint`)}
          className="@2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center"
        >
          <Controller
            control={form.control}
            name={`features.${key}`}
            render={({ field }) => (
              <Switch
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked)}
                aria-label={t(`settings.features.${key}`)}
              />
            )}
          />
        </SettingsRow>
      ))}
    </SettingsSection>
  );
}
