"use client";

import {
  Field,
  FieldLabel,
  Switch,
} from "@systemcraft/design-system/components";

export function GlobalSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <Field>
        <FieldLabel>{label}</FieldLabel>
      </Field>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}
