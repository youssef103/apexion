"use client";

import { WIDGET_COLORS, type WidgetColor } from "@systemcraft/shared";
import { CheckIcon, PaletteIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { Controller, useWatch } from "react-hook-form";
import {
  RadioGroup,
  RadioGroupItem,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { cn } from "@/lib/utils";
import { buttonColors, formatContrastRatio } from "../../lib/appearance";
import { resolveCopy } from "../../lib/form";
import type { CalendarWidgetForm } from "./form";

type ColorNameKey =
  | "colors.blue"
  | "colors.indigo"
  | "colors.violet"
  | "colors.pink"
  | "colors.red"
  | "colors.orange"
  | "colors.green";

const colorNameKeys: Record<(typeof WIDGET_COLORS)[number], ColorNameKey> = {
  "#2563eb": "colors.blue",
  "#4f46e5": "colors.indigo",
  "#7c3aed": "colors.violet",
  "#db2777": "colors.pink",
  "#dc2626": "colors.red",
  "#c2410c": "colors.orange",
  "#15803d": "colors.green",
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function ColorSwatches({
  value,
  onChange,
}: {
  value: WidgetColor;
  onChange: (color: WidgetColor) => void;
}) {
  const t = useTranslations("calendarWidgets");
  const selected = buttonColors(value);

  return (
    <>
      <RadioGroup
        aria-label={t("settings.appearance.accent")}
        value={value}
        onValueChange={(next) => {
          if (typeof next === "string" && HEX_COLOR.test(next)) onChange(next);
        }}
        className="flex flex-wrap gap-3"
      >
        {WIDGET_COLORS.map((color) => {
          const accent = buttonColors(color);
          const name = t(colorNameKeys[color]);
          return (
            <RadioGroupItem
              key={color}
              value={color}
              aria-label={name}
              title={name}
              style={
                {
                  "--swatch": accent.background,
                  "--swatch-foreground": accent.foreground,
                } as CSSProperties
              }
              className={cn(
                "size-8 border-0 bg-(--swatch) outline-offset-2 outline-(--swatch) transition-transform duration-150 ease-out hover:scale-105 active:scale-95 motion-reduce:transition-none dark:bg-(--swatch) data-checked:bg-(--swatch) data-checked:outline-2 data-checked:outline-solid dark:data-checked:bg-(--swatch)",
                "[&_[data-slot=radio-group-indicator]_span]:size-2.5 [&_[data-slot=radio-group-indicator]_span]:bg-(--swatch-foreground)",
              )}
            />
          );
        })}
      </RadioGroup>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg ring-1 ring-foreground/10 transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring hover:ring-foreground/20">
          <span
            className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg"
            style={{ backgroundColor: value, color: selected.foreground }}
          >
            <span aria-hidden className="text-sm font-semibold">
              Aa
            </span>
            <input
              type="color"
              aria-label={t("settings.appearance.customColorLabel")}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </span>
          <span className="pe-3 text-sm font-medium">
            {t("settings.appearance.customColor")}
          </span>
        </label>
        <code
          dir="ltr"
          className="rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground tabular-nums"
        >
          {value.toUpperCase()}
        </code>
      </div>
    </>
  );
}

function ButtonTextPreview({
  color,
  label,
}: {
  color: WidgetColor;
  label: string;
}) {
  const t = useTranslations("calendarWidgets");
  const colors = buttonColors(color);
  const light = colors.foreground.toLowerCase() === "#ffffff";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        aria-hidden
        className="inline-flex h-10 max-w-full items-center truncate rounded-full px-4 text-sm font-medium shadow-soft"
        style={{ backgroundColor: colors.background, color: colors.foreground }}
      >
        {label}
      </span>
      <div className="flex flex-col gap-0.5 text-[13px]">
        <p className="font-medium">
          {light
            ? t("settings.appearance.white")
            : t("settings.appearance.dark")}
          <span className="text-muted-foreground">
            {" · "}
            {t("settings.appearance.contrast", {
              ratio: formatContrastRatio(colors.ratio),
            })}
          </span>
        </p>
        <p
          className={cn(
            "flex items-center gap-1.5",
            colors.meetsAA ? "text-muted-foreground" : "text-destructive",
          )}
        >
          {colors.meetsAA ? (
            <CheckIcon className="size-3.5" aria-hidden />
          ) : (
            <TriangleAlertIcon className="size-3.5" aria-hidden />
          )}
          {colors.meetsAA
            ? t("settings.appearance.contrastPasses")
            : t("settings.appearance.contrastFails")}
        </p>
      </div>
    </div>
  );
}

export function AppearanceSection({ form }: { form: CalendarWidgetForm }) {
  const t = useTranslations("calendarWidgets");
  const [color, buttonLabel] = useWatch({
    control: form.control,
    name: ["color", "buttonLabel"],
  });

  return (
    <SettingsSection
      id="appearance"
      icon={<PaletteIcon />}
      title={t("settings.appearance.title")}
      description={t("settings.appearance.description")}
    >
      <SettingsRow
        label={t("settings.appearance.accent")}
        description={t("settings.appearance.accentHint")}
      >
        <Controller
          control={form.control}
          name="color"
          render={({ field }) => (
            <ColorSwatches value={field.value} onChange={field.onChange} />
          )}
        />
      </SettingsRow>
      <SettingsRow
        label={t("settings.appearance.buttonText")}
        description={t("settings.appearance.buttonTextHint")}
      >
        <ButtonTextPreview
          color={color}
          label={resolveCopy(buttonLabel, t("defaults.buttonLabel"))}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
