"use client";

import {
  Button,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import type {
  EmailLeafBlock,
  EmailTemplateBlockAlignment,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MergeInput, MergeTextarea } from "../merge-fields";
import { normalizeBoundedNumber } from "./email-block-fields-logic";

const ALIGNMENTS = ["left", "center", "right"] as const;
const COLOR_FALLBACK = {
  heading: "#111827",
  text: "#374151",
  buttonBackground: "#111827",
  buttonText: "#ffffff",
} as const;

export function clamp(
  value: number,
  min: number,
  max: number,
  fallback: number,
) {
  return Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

export function ColorField({
  label,
  value,
  fallback,
  resetLabel,
  onChange,
}: {
  label: string;
  value: string | undefined;
  fallback: string;
  resetLabel: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={value ?? fallback}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-12 cursor-pointer rounded-lg border bg-transparent p-1"
        />
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {value ?? fallback}
        </span>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(undefined)}
          >
            {resetLabel}
          </Button>
        ) : null}
      </div>
    </Field>
  );
}

function BoundedNumberField({
  label,
  value,
  min,
  max,
  fallback,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  fallback: number;
  onCommit: (value: number) => void;
}) {
  const [draftState, setDraftState] = useState({ value, draft: String(value) });
  let draft = draftState.draft;
  if (draftState.value !== value) {
    draft = String(value);
    setDraftState({ value, draft });
  }

  const commit = () => {
    const next = normalizeBoundedNumber(draft, min, max, fallback);
    setDraftState({ value: next, draft: String(next) });
    onCommit(next);
  };

  return (
    <Input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      value={draft}
      onChange={(event) =>
        setDraftState({ value, draft: event.target.value })
      }
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
    />
  );
}

function AlignField({
  value,
  onChange,
}: {
  value: EmailTemplateBlockAlignment;
  onChange: (value: EmailTemplateBlockAlignment) => void;
}) {
  const t = useTranslations("marketing");
  return (
    <Field>
      <FieldLabel>{t("emails.blockAlignment")}</FieldLabel>
      <Select
        value={value}
        items={ALIGNMENTS.map((entry) => ({
          value: entry,
          label: t(`emails.align${entry}`),
        }))}
        onValueChange={(next) =>
          next && onChange(next as EmailTemplateBlockAlignment)
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ALIGNMENTS.map((entry) => (
            <SelectItem key={entry} value={entry}>
              {t(`emails.align${entry}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function BlockFields({
  block,
  update,
}: {
  block: EmailLeafBlock;
  update: (patch: Partial<EmailLeafBlock>) => void;
}) {
  const t = useTranslations("marketing");
  const resetLabel = t("emails.resetColor");

  switch (block.type) {
    case "heading":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel>{t("emails.blockContent")}</FieldLabel>
            <MergeInput
              value={block.text}
              maxLength={500}
              autoFocus
              onValueChange={(text) => update({ text })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("emails.blockHeadingLevel")}</FieldLabel>
            <Select
              value={block.level}
              items={[
                { value: "h1", label: t("emails.headingLevel1") },
                { value: "h2", label: t("emails.headingLevel2") },
                { value: "h3", label: t("emails.headingLevel3") },
              ]}
              onValueChange={(value) =>
                value && update({ level: value as "h1" | "h2" | "h3" })
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="h1">{t("emails.headingLevel1")}</SelectItem>
                <SelectItem value="h2">{t("emails.headingLevel2")}</SelectItem>
                <SelectItem value="h3">{t("emails.headingLevel3")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <AlignField
            value={block.align}
            onChange={(align) => update({ align })}
          />
          <ColorField
            label={t("emails.blockTextColor")}
            value={block.color}
            fallback={COLOR_FALLBACK.heading}
            resetLabel={resetLabel}
            onChange={(color) => update({ color })}
          />
        </div>
      );
    case "text":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel>{t("emails.blockContent")}</FieldLabel>
            <MergeTextarea
              rows={4}
              value={block.text}
              maxLength={5000}
              autoFocus
              onValueChange={(text) => update({ text })}
            />
          </Field>
          <AlignField
            value={block.align}
            onChange={(align) => update({ align })}
          />
          <ColorField
            label={t("emails.blockTextColor")}
            value={block.color}
            fallback={COLOR_FALLBACK.text}
            resetLabel={resetLabel}
            onChange={(color) => update({ color })}
          />
        </div>
      );
    case "button":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t("emails.blockButtonLabel")}</FieldLabel>
            <MergeInput
              value={block.label}
              maxLength={200}
              autoFocus
              onValueChange={(label) => update({ label })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("emails.blockButtonUrl")}</FieldLabel>
            <MergeInput
              type="url"
              placeholder="https://example.com"
              value={block.url}
              onValueChange={(url) => update({ url })}
            />
          </Field>
          <ColorField
            label={t("emails.blockButtonBackground")}
            value={block.background}
            fallback={COLOR_FALLBACK.buttonBackground}
            resetLabel={resetLabel}
            onChange={(background) => update({ background })}
          />
          <ColorField
            label={t("emails.blockTextColor")}
            value={block.color}
            fallback={COLOR_FALLBACK.buttonText}
            resetLabel={resetLabel}
            onChange={(color) => update({ color })}
          />
          <AlignField
            value={block.align}
            onChange={(align) => update({ align })}
          />
        </div>
      );
    case "image":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel>{t("emails.blockImageUrl")}</FieldLabel>
            <MergeInput
              type="url"
              placeholder="https://example.com/image.png"
              value={block.url}
              autoFocus
              onValueChange={(url) => update({ url })}
            />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel>{t("emails.blockImageAlt")}</FieldLabel>
            <MergeInput
              value={block.alt}
              maxLength={300}
              onValueChange={(alt) => update({ alt })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("emails.blockImageWidth")}</FieldLabel>
            <BoundedNumberField
              label={t("emails.blockImageWidth")}
              value={block.width}
              min={10}
              max={100}
              fallback={10}
              onCommit={(width) => update({ width })}
            />
          </Field>
          <AlignField
            value={block.align}
            onChange={(align) => update({ align })}
          />
        </div>
      );
    case "quote":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2">
            <FieldLabel>{t("emails.blockContent")}</FieldLabel>
            <MergeTextarea
              rows={3}
              value={block.text}
              maxLength={1000}
              autoFocus
              onValueChange={(text) => update({ text })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("emails.blockQuoteAuthor")}</FieldLabel>
            <MergeInput
              value={block.author}
              maxLength={200}
              onValueChange={(author) => update({ author })}
            />
          </Field>
          <AlignField
            value={block.align}
            onChange={(align) => update({ align })}
          />
        </div>
      );
    case "list":
      return (
        <div className="grid gap-3">
          <Field>
            <FieldLabel>{t("emails.blockListItems")}</FieldLabel>
            <MergeTextarea
              rows={5}
              value={block.items.join("\n")}
              autoFocus
              onValueChange={(items) =>
                update({ items: items.split("\n").slice(0, 20) })
              }
            />
            <p className="text-xs text-muted-foreground">
              {t("emails.blockListHint")}
            </p>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={block.ordered}
              onCheckedChange={(ordered) => update({ ordered })}
            />
            {t("emails.blockListOrdered")}
          </label>
        </div>
      );
    case "spacer":
      return (
        <Field>
          <FieldLabel>{t("emails.blockSpacerHeight")}</FieldLabel>
          <BoundedNumberField
            label={t("emails.blockSpacerHeight")}
            value={block.height}
            min={8}
            max={160}
            fallback={8}
            onCommit={(height) => update({ height })}
          />
        </Field>
      );
    case "divider":
      return null;
    default: {
      const neverBlock: never = block;
      return neverBlock;
    }
  }
}
