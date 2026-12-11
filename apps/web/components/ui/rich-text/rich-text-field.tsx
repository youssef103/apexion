"use client";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { richTextLength } from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";
import { RichTextEditor, type RichTextEditorProps } from "./rich-text-editor";

type RichTextFieldProps = Omit<
  RichTextEditorProps,
  "ariaLabel" | "labelledBy" | "describedBy" | "id" | "invalid"
> & {
  label: string;
  description?: string;
  /** Validation message; also marks the editor invalid. */
  error?: string;
  /** Shows a visible-character counter against this limit. */
  maxLength?: number;
  className?: string;
};

/** A labelled rich-text field with optional description, error and counter. */
export function RichTextField({
  label,
  description,
  error,
  maxLength,
  className,
  value,
  ...editor
}: RichTextFieldProps) {
  const t = useTranslations("common.richText");
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const countId = `${id}-count`;
  const length = richTextLength(value);
  const over = maxLength !== undefined && length > maxLength;
  const describedBy =
    [description ? descriptionId : null, maxLength ? countId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <Field className={className} data-invalid={error || over || undefined}>
      <FieldLabel id={labelId}>{label}</FieldLabel>
      {description ? (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      ) : null}
      <RichTextEditor
        {...editor}
        value={value}
        id={`${id}-editor`}
        ariaLabel={label}
        labelledBy={labelId}
        describedBy={describedBy}
        invalid={Boolean(error) || over}
      />
      <div className="flex items-start justify-between gap-4">
        {error ? <FieldError>{error}</FieldError> : <span />}
        {maxLength ? (
          <p
            id={countId}
            className={cn(
              "ms-auto shrink-0 text-xs text-muted-foreground tabular-nums",
              over && "text-destructive",
            )}
          >
            {t("characterCount", { count: length, max: maxLength })}
          </p>
        ) : null}
      </div>
    </Field>
  );
}
