"use client";

import {
  AGENT_AVATAR_MAX_BYTES,
  AGENT_AVATAR_MIME_TYPES,
  WIDGET_COLORS,
  WIDGET_COLOR_LABELS,
  WIDGET_POSITIONS,
  type WidgetColor,
  type WidgetPosition,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { Controller, useWatch } from "react-hook-form";
import type { CSSProperties } from "react";
import { Dropzone } from "@/components/dashboard/dropzone";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import {
  Button,
  FieldDescription,
  FieldError,
  Input,
  Progress,
  RadioGroup,
  RadioGroupItem,
} from "@systemcraft/design-system/components";

import { WidgetAvatar } from "@/components/widget/widget-avatar";
import {
  widgetAccent,
  widgetThemeStyle,
} from "@/components/widget/widget-theme";
import { cn } from "@/lib/utils";
import type { WidgetSettingsForm } from "./form";
import type { AvatarUpload } from "./use-avatar-upload";

const colorLabels: Record<string, string> = WIDGET_COLOR_LABELS;

type PositionLabelKey =
  "settings.appearance.bottomLeft" | "settings.appearance.bottomRight";

const positionLabelKeys: Record<WidgetPosition, PositionLabelKey> = {
  "bottom-left": "settings.appearance.bottomLeft",
  "bottom-right": "settings.appearance.bottomRight",
};

function AvatarRow({
  agentName,
  avatarUrl,
  upload,
}: {
  agentName: string;
  avatarUrl: string;
  upload: AvatarUpload;
}) {
  const t = useTranslations("widget");
  const uploading = upload.progress !== null;
  return (
    <SettingsRow
      label={t("settings.appearance.avatar")}
      description={t("settings.appearance.avatarHint")}
    >
      <div className="flex flex-wrap items-center gap-4">
        <WidgetAvatar
          name={agentName}
          src={avatarUrl}
          className="size-14 ring-1 ring-foreground/10"
        />
        <Dropzone
          compact
          accept={AGENT_AVATAR_MIME_TYPES}
          maxBytes={AGENT_AVATAR_MAX_BYTES}
          disabled={uploading || upload.removing}
          title={
            uploading
              ? t("common.uploading")
              : upload.url
                ? t("settings.appearance.replaceImage")
                : t("settings.appearance.dropImage")
          }
          hint={
            uploading || upload.url
              ? undefined
              : t("settings.appearance.requirements", {
                  max: AGENT_AVATAR_MAX_BYTES / (1024 * 1024),
                })
          }
          onFiles={([file]) => file && upload.select(file)}
          onReject={([rejection]) => rejection && upload.fail(rejection.reason)}
          className="min-w-48 flex-1"
        >
          {uploading ? (
            <Progress
              value={upload.progress}
              aria-label={t("settings.appearance.uploadProgress")}
              className="ms-auto w-24"
            />
          ) : null}
        </Dropzone>
        {upload.url ? (
          <Button
            type="button"
            variant="ghost"
            disabled={uploading || upload.removing}
            onClick={upload.remove}
          >
            {upload.removing
              ? t("settings.appearance.removing")
              : t("settings.appearance.remove")}
          </Button>
        ) : null}
      </div>
      {upload.error ? (
        <FieldError>{upload.error}</FieldError>
      ) : upload.url ? null : (
        <FieldDescription>
          {t("settings.appearance.generatedAvatar")}
        </FieldDescription>
      )}
    </SettingsRow>
  );
}

function ColorSwatches({
  value,
  onChange,
}: {
  value: WidgetColor;
  onChange: (color: WidgetColor) => void;
}) {
  const t = useTranslations("widget");
  const selected = widgetAccent(value);

  return (
    <>
      <RadioGroup
        aria-label={t("settings.appearance.accent")}
        value={value}
        onValueChange={(next) => {
          if (/^#[0-9a-fA-F]{6}$/.test(next)) onChange(next);
        }}
        className="flex flex-wrap gap-3"
      >
        {WIDGET_COLORS.map((color) => {
          const accent = widgetAccent(color);
          return (
            <RadioGroupItem
              key={color}
              value={color}
              aria-label={colorLabels[color]}
              title={colorLabels[color]}
              style={
                {
                  "--swatch": accent.background,
                  "--swatch-foreground": accent.foreground,
                } as CSSProperties
              }
              className={cn(
                "size-8 border-0 bg-(--swatch) outline-offset-2 outline-(--swatch) transition-transform duration-150 ease-out hover:scale-105 active:scale-95 dark:bg-(--swatch) data-checked:bg-(--swatch) data-checked:outline-2 data-checked:outline-solid dark:data-checked:bg-(--swatch)",
                "[&_[data-slot=radio-group-indicator]_span]:size-2.5 [&_[data-slot=radio-group-indicator]_span]:bg-(--swatch-foreground)",
              )}
            />
          );
        })}
      </RadioGroup>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="group flex min-h-11 cursor-pointer items-center gap-3 rounded-lg ring-1 ring-foreground/10 transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring hover:ring-foreground/20">
          <span
            className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg"
            style={{ backgroundColor: value, color: selected.foreground }}
          >
            <span aria-hidden="true" className="text-sm font-semibold">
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
        <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground tabular-nums">
          {value.toUpperCase()}
        </code>
        <FieldDescription>{t("settings.appearance.contrast")}</FieldDescription>
      </div>
    </>
  );
}

/** A tiny page with the widget docked in the corner, in the chosen accent color. */
function PositionIllustration({ position }: { position: WidgetPosition }) {
  const end = position === "bottom-right";
  return (
    <span
      aria-hidden
      className="relative block aspect-[2/1] w-full overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10"
    >
      <span
        className={cn(
          "absolute top-3 flex w-1/3 flex-col gap-1.5",
          end ? "left-3" : "right-3 items-end",
        )}
      >
        <span className="h-1.5 w-3/5 rounded-full bg-foreground/15" />
        <span className="h-1 w-full rounded-full bg-foreground/8" />
        <span className="h-1 w-4/5 rounded-full bg-foreground/8" />
      </span>
      <span
        className={cn(
          "absolute top-[12%] bottom-2 flex w-[30%] flex-col gap-1",
          end ? "right-2 items-end" : "left-2 items-start",
        )}
      >
        <span className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-md bg-card shadow-soft ring-1 ring-foreground/15">
          <span className="h-[18%] shrink-0 bg-(--widget-accent)" />
          <span className="mx-[10%] mt-[9%] h-[6%] w-1/2 rounded-full bg-foreground/15" />
          <span className="mx-[10%] mt-[6%] h-[6%] w-3/4 rounded-full bg-foreground/10" />
          <span className="mx-[8%] mt-auto mb-[8%] h-[10%] rounded-sm bg-foreground/8" />
        </span>
        <span className="aspect-square h-[16%] max-h-5 shrink-0 rounded-full bg-(--widget-accent) shadow-soft" />
      </span>
    </span>
  );
}

export function AppearanceSection({
  form,
  agentName,
  avatarUrl,
  upload,
}: {
  form: WidgetSettingsForm;
  agentName: string;
  avatarUrl: string;
  upload: AvatarUpload;
}) {
  const t = useTranslations("widget");
  const { errors } = form.formState;
  const color = useWatch({ control: form.control, name: "color" });

  return (
    <SettingsSection
      id="appearance"
      title={t("settings.appearance.title")}
      description={t("settings.appearance.description")}
    >
      <SettingsRow
        label={t("settings.appearance.agentName")}
        htmlFor="agent-name"
        description={t("settings.appearance.agentNameHint")}
      >
        <Input
          id="agent-name"
          size="lg"
          autoComplete="off"
          aria-invalid={!!errors.agentName}
          {...form.register("agentName")}
        />
        <FieldError errors={[errors.agentName]} />
      </SettingsRow>

      <AvatarRow agentName={agentName} avatarUrl={avatarUrl} upload={upload} />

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
        label={t("settings.appearance.position")}
        description={t("settings.appearance.positionHint")}
      >
        <Controller
          control={form.control}
          name="position"
          render={({ field }) => (
            <RadioGroup
              aria-label={t("settings.appearance.position")}
              value={field.value}
              onValueChange={(next) => {
                const position = WIDGET_POSITIONS.find(
                  (option) => option === next,
                );
                if (position) field.onChange(position);
              }}
              className="grid grid-cols-2 gap-3"
              style={widgetThemeStyle(color)}
            >
              {WIDGET_POSITIONS.map((position) => (
                <label
                  key={position}
                  htmlFor={`position-${position}`}
                  className="flex cursor-pointer flex-col gap-2.5 rounded-xl p-2 ring-1 ring-foreground/10 transition-colors duration-150 hover:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring has-data-checked:bg-muted/60 has-data-checked:ring-2 has-data-checked:ring-foreground"
                >
                  <PositionIllustration position={position} />
                  <span className="flex items-center justify-between gap-2 px-0.5 pb-0.5 text-sm font-medium">
                    {t(positionLabelKeys[position])}
                    <RadioGroupItem
                      id={`position-${position}`}
                      value={position}
                    />
                  </span>
                </label>
              ))}
            </RadioGroup>
          )}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
