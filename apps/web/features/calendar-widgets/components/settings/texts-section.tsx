"use client";

import {
  CALENDAR_WIDGET_BUTTON_LABEL_MAX,
  CALENDAR_WIDGET_CONFIRMATION_MAX,
  CALENDAR_WIDGET_TITLE_MAX,
} from "@systemcraft/shared";
import { TypeIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useWatch } from "react-hook-form";
import { FieldError, Input } from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { richTextToPlain } from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";
import type { CalendarWidgetForm } from "./form";

function CharacterCount({
  id,
  value,
  max,
  error,
}: {
  id: string;
  value: string;
  max: number;
  error: boolean;
}) {
  const t = useTranslations("calendarWidgets");
  const length = value.trim().length;
  const over = length > max;
  return (
    <div className="flex items-start justify-between gap-4">
      {error || over ? (
        <FieldError>{t("settings.texts.tooLong", { max })}</FieldError>
      ) : null}
      <p
        id={id}
        className={cn(
          "ms-auto shrink-0 text-xs text-muted-foreground tabular-nums",
          over && "text-destructive",
        )}
      >
        <span aria-hidden>
          {length}/{max}
        </span>
        <span className="sr-only">
          {t("settings.texts.count", { count: length, max })}
        </span>
      </p>
    </div>
  );
}

export function TextsSection({ form }: { form: CalendarWidgetForm }) {
  const t = useTranslations("calendarWidgets");
  const { errors } = form.formState;
  const [mode, title, buttonLabel, confirmationMessage] = useWatch({
    control: form.control,
    name: ["mode", "title", "buttonLabel", "confirmationMessage"],
  });

  return (
    <SettingsSection
      id="texts"
      icon={<TypeIcon />}
      title={t("settings.texts.title")}
      description={t("settings.texts.description")}
    >
      <SettingsRow
        label={t("settings.texts.widgetTitle")}
        htmlFor="calendar-widget-title"
        description={t("settings.texts.widgetTitleHint")}
      >
        <Input
          id="calendar-widget-title"
          size="lg"
          autoComplete="off"
          placeholder={t("defaults.title")}
          aria-invalid={!!errors.title}
          aria-describedby="calendar-widget-title-count"
          {...form.register("title")}
        />
        <CharacterCount
          id="calendar-widget-title-count"
          value={title}
          max={CALENDAR_WIDGET_TITLE_MAX}
          error={!!errors.title}
        />
      </SettingsRow>

      <SettingsRow
        label={t("settings.texts.buttonLabel")}
        htmlFor="calendar-widget-button-label"
        description={
          mode === "floating"
            ? t("settings.texts.buttonLabelHint")
            : t("settings.texts.buttonLabelInlineHint")
        }
      >
        <Input
          id="calendar-widget-button-label"
          size="lg"
          autoComplete="off"
          placeholder={t("defaults.buttonLabel")}
          aria-invalid={!!errors.buttonLabel}
          aria-describedby="calendar-widget-button-label-count"
          {...form.register("buttonLabel")}
        />
        <CharacterCount
          id="calendar-widget-button-label-count"
          value={buttonLabel}
          max={CALENDAR_WIDGET_BUTTON_LABEL_MAX}
          error={!!errors.buttonLabel}
        />
      </SettingsRow>

      <SettingsRow
        label={t("settings.texts.confirmation")}
        htmlFor="calendar-widget-confirmation"
        description={t("settings.texts.confirmationHint")}
      >
        <Controller
          control={form.control}
          name="confirmationMessage"
          render={({ field }) => (
            <RichTextEditor
              ai="generic"
              id="calendar-widget-confirmation"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              ariaLabel={t("settings.texts.confirmation")}
              placeholder={t("defaults.confirmationMessage")}
              describedBy="calendar-widget-confirmation-count"
              invalid={!!errors.confirmationMessage}
              minHeight="5rem"
            />
          )}
        />
        <CharacterCount
          id="calendar-widget-confirmation-count"
          value={richTextToPlain(confirmationMessage)}
          max={CALENDAR_WIDGET_CONFIRMATION_MAX}
          error={!!errors.confirmationMessage}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
