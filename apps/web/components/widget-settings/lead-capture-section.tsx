"use client";

import {
  GREETING_MAX_LENGTH,
  LEAD_WAIT_MINUTES_MAX,
  LEAD_WAIT_MINUTES_MIN,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { Controller, useWatch } from "react-hook-form";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import {
  FieldError,
  Input,
  Switch,
} from "@systemcraft/design-system/components";

import type { WidgetSettingsForm } from "./form";

const LABEL_FIELDS = [
  { key: "name", labelKey: "settings.lead.fieldName" },
  { key: "email", labelKey: "settings.lead.fieldEmail" },
  { key: "phone", labelKey: "settings.lead.fieldPhone" },
  { key: "company", labelKey: "settings.lead.fieldCompany" },
] as const;

/** Optional contact request shown once after a visitor's first message. */
export function LeadCaptureSection({ form }: { form: WidgetSettingsForm }) {
  const t = useTranslations("widget");
  const enabled = useWatch({
    control: form.control,
    name: "leadCapture.enabled",
  });
  const waitingFallbackEnabled = useWatch({
    control: form.control,
    name: "leadCapture.waitingFallback.enabled",
  });
  const { errors } = form.formState;
  const promptLength = form.watch("leadCapture.prompt")?.length ?? 0;

  return (
    <SettingsSection
      id="lead-capture"
      title={t("settings.lead.title")}
      description={t("settings.lead.description")}
    >
      <SettingsRow
        label={t("settings.lead.showCard")}
        description={t("settings.lead.showCardHint")}
      >
        <Controller
          control={form.control}
          name="leadCapture.enabled"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onCheckedChange={field.onChange}
              aria-label={t("settings.lead.showCard")}
            />
          )}
        />
      </SettingsRow>

      <SettingsRow
        label={t("settings.lead.prompt")}
        htmlFor="lead-capture-prompt"
        description={t("settings.lead.promptHint")}
      >
        <Input
          id="lead-capture-prompt"
          maxLength={GREETING_MAX_LENGTH}
          disabled={!enabled}
          aria-invalid={Boolean(errors.leadCapture?.prompt)}
          {...form.register("leadCapture.prompt")}
        />
        <div className="flex items-start justify-between gap-4">
          <FieldError errors={[errors.leadCapture?.prompt]} />
          <p className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">
            {promptLength}/{GREETING_MAX_LENGTH}
          </p>
        </div>
      </SettingsRow>

      <SettingsRow
        label={t("settings.lead.askIfNoOne")}
        description={t("settings.lead.askIfNoOneHint")}
      >
        <Controller
          control={form.control}
          name="leadCapture.waitingFallback.enabled"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onCheckedChange={field.onChange}
              aria-label={t("settings.lead.askIfNoOne")}
            />
          )}
        />
      </SettingsRow>

      <SettingsRow
        label={t("settings.lead.wait")}
        htmlFor="lead-capture-wait-minutes"
        description={t("settings.lead.waitHint", {
          min: LEAD_WAIT_MINUTES_MIN,
          max: LEAD_WAIT_MINUTES_MAX,
        })}
      >
        <Input
          id="lead-capture-wait-minutes"
          type="number"
          min={LEAD_WAIT_MINUTES_MIN}
          max={LEAD_WAIT_MINUTES_MAX}
          disabled={!waitingFallbackEnabled}
          aria-invalid={Boolean(errors.leadCapture?.waitingFallback?.minutes)}
          {...form.register("leadCapture.waitingFallback.minutes", {
            valueAsNumber: true,
          })}
        />
        <FieldError errors={[errors.leadCapture?.waitingFallback?.minutes]} />
      </SettingsRow>

      <SettingsRow
        label={t("settings.lead.fieldLabels")}
        description={t("settings.lead.fieldLabelsHint")}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {LABEL_FIELDS.map(({ key, labelKey }) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label
                htmlFor={`lead-capture-label-${key}`}
                className="text-xs font-medium text-muted-foreground"
              >
                {t(labelKey)}
              </label>
              <Input
                id={`lead-capture-label-${key}`}
                disabled={!enabled}
                aria-invalid={Boolean(errors.leadCapture?.labels?.[key])}
                {...form.register(`leadCapture.labels.${key}`)}
              />
              <FieldError errors={[errors.leadCapture?.labels?.[key]]} />
            </div>
          ))}
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}
