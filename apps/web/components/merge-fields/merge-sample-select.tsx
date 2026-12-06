"use client";

import {
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { MergeSampleOption } from "./use-merge-samples";

export const GENERIC_SAMPLE_VALUE = "__generic__";

/**
 * Chooses which contact fills merge fields in the preview and test send. The
 * generic sample is always first; real contacts appear when they can be read.
 */
export function MergeSampleSelect({
  value,
  onValueChange,
  contacts,
}: {
  /** A contact id, or `null` for the generic sample. */
  value: string | null;
  onValueChange: (id: string | null) => void;
  contacts: readonly MergeSampleOption[];
}) {
  const t = useTranslations("marketing");
  const current = value ?? GENERIC_SAMPLE_VALUE;
  const items = [
    { value: GENERIC_SAMPLE_VALUE, label: t("mergeFields.sampleGeneric") },
    ...contacts.map((contact) => ({
      value: contact.id ?? GENERIC_SAMPLE_VALUE,
      label: contact.label,
    })),
  ];
  return (
    <Field>
      <FieldLabel>{t("mergeFields.previewAs")}</FieldLabel>
      <Select
        value={current}
        items={items}
        onValueChange={(next) =>
          next && onValueChange(next === GENERIC_SAMPLE_VALUE ? null : next)
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
