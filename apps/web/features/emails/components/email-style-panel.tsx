"use client";

import {
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  EMAIL_FONT_IDS,
  EMAIL_STYLE_DEFAULTS,
  EMAIL_WIDTH_RANGE,
  type EmailDocumentStyle,
  type EmailFontId,
} from "@systemcraft/shared";
import { ChevronDownIcon, PaletteIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ColorField, clamp } from "./email-block-fields";

/** Drop keys that are back at their default so stored documents stay minimal. */
function tidy(style: EmailDocumentStyle): EmailDocumentStyle | undefined {
  const next: EmailDocumentStyle = {};
  if (style.width !== undefined && style.width !== EMAIL_STYLE_DEFAULTS.width) {
    next.width = style.width;
  }
  if (style.background) next.background = style.background;
  if (style.font && style.font !== EMAIL_STYLE_DEFAULTS.font) {
    next.font = style.font;
  }
  if (style.link) next.link = style.link;
  return Object.keys(next).length > 0 ? next : undefined;
}

export function EmailStylePanel({
  style,
  onChange,
}: {
  style: EmailDocumentStyle | undefined;
  onChange: (style: EmailDocumentStyle | undefined) => void;
}) {
  const t = useTranslations("marketing");
  // Free-typing buffer for the width field; clamped only when the field is left.
  const [widthDraft, setWidthDraft] = useState<string | null>(null);
  const current = style ?? {};
  const patch = (next: Partial<EmailDocumentStyle>) =>
    onChange(tidy({ ...current, ...next }));
  const resetLabel = t("emails.resetColor");
  const commitWidth = () => {
    if (widthDraft === null) return;
    setWidthDraft(null);
    if (widthDraft.trim() === "") return;
    patch({
      width: clamp(
        Number(widthDraft),
        EMAIL_WIDTH_RANGE.min,
        EMAIL_WIDTH_RANGE.max,
        EMAIL_STYLE_DEFAULTS.width,
      ),
    });
  };

  return (
    <details className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl p-2.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <PaletteIcon className="size-4 text-muted-foreground" aria-hidden />
        {t("emails.builder.styleTitle")}
        <ChevronDownIcon
          className="ms-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
        <Field>
          <FieldLabel>{t("emails.builder.styleWidth")}</FieldLabel>
          <Input
            type="number"
            min={EMAIL_WIDTH_RANGE.min}
            max={EMAIL_WIDTH_RANGE.max}
            step={10}
            value={widthDraft ?? current.width ?? EMAIL_STYLE_DEFAULTS.width}
            onChange={(event) => setWidthDraft(event.target.value)}
            onBlur={commitWidth}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitWidth();
            }}
          />
          <p className="text-xs text-muted-foreground">
            {t("emails.builder.styleWidthHint", {
              min: EMAIL_WIDTH_RANGE.min,
              max: EMAIL_WIDTH_RANGE.max,
            })}
          </p>
        </Field>
        <Field>
          <FieldLabel>{t("emails.builder.styleFont")}</FieldLabel>
          <Select
            value={current.font ?? EMAIL_STYLE_DEFAULTS.font}
            items={EMAIL_FONT_IDS.map((id) => ({
              value: id,
              label: t(`emails.builder.font.${id}`),
            }))}
            onValueChange={(value) =>
              value && patch({ font: value as EmailFontId })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EMAIL_FONT_IDS.map((id) => (
                <SelectItem key={id} value={id}>
                  {t(`emails.builder.font.${id}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <ColorField
          label={t("emails.builder.styleBackground")}
          value={current.background}
          fallback="#f3f4f6"
          resetLabel={resetLabel}
          onChange={(background) => patch({ background })}
        />
        <ColorField
          label={t("emails.builder.styleLink")}
          value={current.link}
          fallback={EMAIL_STYLE_DEFAULTS.link}
          resetLabel={resetLabel}
          onChange={(link) => patch({ link })}
        />
      </div>
    </details>
  );
}
