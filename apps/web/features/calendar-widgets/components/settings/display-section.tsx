"use client";

import {
  CALENDAR_WIDGET_MODES,
  CALENDAR_WIDGET_POSITIONS,
  type CalendarWidgetMode,
  type CalendarWidgetPosition,
} from "@systemcraft/shared";
import { LayoutTemplateIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Controller, useWatch } from "react-hook-form";
import {
  RadioGroup,
  RadioGroupItem,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { widgetThemeStyle } from "@/components/widget/widget-theme";
import { cn } from "@/lib/utils";
import type { CalendarWidgetForm } from "./form";

const optionClass =
  "flex cursor-pointer flex-col gap-2.5 rounded-xl p-2 ring-1 ring-foreground/10 transition-colors duration-150 hover:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring has-data-checked:bg-muted/60 has-data-checked:ring-2 has-data-checked:ring-foreground";

function PageLines({ className }: { className?: string }) {
  return (
    <span className={cn("flex flex-col gap-1.5", className)}>
      <span className="h-1.5 w-3/5 rounded-full bg-foreground/15" />
      <span className="h-1 w-full rounded-full bg-foreground/8" />
      <span className="h-1 w-4/5 rounded-full bg-foreground/8" />
    </span>
  );
}

/** A tiny calendar card in the accent color. */
function MiniCalendar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex flex-col overflow-hidden rounded-md bg-card shadow-soft ring-1 ring-foreground/15",
        className,
      )}
    >
      <span className="h-[18%] min-h-1.5 shrink-0 bg-(--widget-accent)" />
      <span className="grid flex-1 grid-cols-4 content-center gap-[3px] p-[8%]">
        {Array.from({ length: 8 }, (_, index) => (
          <span
            key={index}
            className={cn(
              "aspect-square rounded-[2px]",
              index === 5 ? "bg-(--widget-accent)" : "bg-foreground/10",
            )}
          />
        ))}
      </span>
    </span>
  );
}

function ModeIllustration({ mode }: { mode: CalendarWidgetMode }) {
  switch (mode) {
    case "floating":
      return (
        <span
          aria-hidden
          className="relative block aspect-[2/1] w-full overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10"
        >
          <PageLines className="absolute start-3 top-3 w-1/3" />
          <span className="absolute end-2 bottom-2 flex h-[80%] w-[30%] flex-col items-end gap-1">
            <MiniCalendar className="min-h-0 w-full flex-1" />
            <span className="h-[16%] w-3/4 shrink-0 rounded-full bg-(--widget-accent) shadow-soft" />
          </span>
        </span>
      );
    case "inline":
      return (
        <span
          aria-hidden
          className="relative flex aspect-[2/1] w-full flex-col gap-1.5 overflow-hidden rounded-md bg-muted p-3 ring-1 ring-foreground/10"
        >
          <PageLines className="w-1/2" />
          <MiniCalendar className="mx-auto min-h-0 w-1/2 flex-1" />
        </span>
      );
    default: {
      const unhandled: never = mode;
      return unhandled;
    }
  }
}

/** The page corner the button docks to. Positions are physical on the visitor's site. */
function PositionIllustration({
  position,
}: {
  position: CalendarWidgetPosition;
}) {
  const right = position === "bottom-right";
  return (
    <span
      aria-hidden
      className="relative block aspect-[2/1] w-full overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10"
    >
      <PageLines
        className={cn("absolute top-3 w-1/3", right ? "left-3" : "right-3")}
      />
      <span
        className={cn(
          "absolute bottom-2 h-[16%] w-1/4 rounded-full bg-(--widget-accent) shadow-soft",
          right ? "right-2" : "left-2",
        )}
      />
    </span>
  );
}

function OptionCard({
  id,
  value,
  illustration,
  label,
  description,
}: {
  id: string;
  value: string;
  illustration: ReactNode;
  label: string;
  description?: string;
}) {
  return (
    <label htmlFor={id} className={optionClass}>
      {illustration}
      <span className="flex items-start justify-between gap-2 px-0.5 pb-0.5">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{label}</span>
          {description ? (
            <span className="text-xs text-muted-foreground">{description}</span>
          ) : null}
        </span>
        <RadioGroupItem id={id} value={value} className="mt-0.5" />
      </span>
    </label>
  );
}

export function DisplaySection({ form }: { form: CalendarWidgetForm }) {
  const t = useTranslations("calendarWidgets");
  const [mode, color] = useWatch({
    control: form.control,
    name: ["mode", "color"],
  });

  return (
    <SettingsSection
      id="display"
      icon={<LayoutTemplateIcon />}
      title={t("settings.display.title")}
      description={t("settings.display.description")}
    >
      <SettingsRow
        label={t("settings.display.type")}
        description={t("settings.display.typeHint")}
      >
        <Controller
          control={form.control}
          name="mode"
          render={({ field }) => (
            <RadioGroup
              aria-label={t("settings.display.type")}
              value={field.value}
              onValueChange={(next) => {
                const value = CALENDAR_WIDGET_MODES.find(
                  (option) => option === next,
                );
                if (value) field.onChange(value);
              }}
              className="grid gap-3 @md:grid-cols-2"
              style={widgetThemeStyle(color)}
            >
              <OptionCard
                id="display-floating"
                value="floating"
                illustration={<ModeIllustration mode="floating" />}
                label={t("modes.floating")}
                description={t("settings.display.floatingDescription")}
              />
              <OptionCard
                id="display-inline"
                value="inline"
                illustration={<ModeIllustration mode="inline" />}
                label={t("modes.inline")}
                description={t("settings.display.inlineDescription")}
              />
            </RadioGroup>
          )}
        />
      </SettingsRow>

      {mode === "floating" ? (
        <SettingsRow
          label={t("settings.display.position")}
          description={t("settings.display.positionHint")}
        >
          <Controller
            control={form.control}
            name="position"
            render={({ field }) => (
              <RadioGroup
                aria-label={t("settings.display.position")}
                value={field.value}
                onValueChange={(next) => {
                  const value = CALENDAR_WIDGET_POSITIONS.find(
                    (option) => option === next,
                  );
                  if (value) field.onChange(value);
                }}
                className="grid grid-cols-2 gap-3"
                style={widgetThemeStyle(color)}
              >
                {CALENDAR_WIDGET_POSITIONS.map((position) => (
                  <OptionCard
                    key={position}
                    id={`position-${position}`}
                    value={position}
                    illustration={<PositionIllustration position={position} />}
                    label={t(`positions.${position}`)}
                  />
                ))}
              </RadioGroup>
            )}
          />
        </SettingsRow>
      ) : null}
    </SettingsSection>
  );
}
