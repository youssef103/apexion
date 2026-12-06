"use client";

import { Input } from "@systemcraft/design-system/components";
import { useState, type ComponentProps } from "react";

/**
 * An input that commits only valid text, yet lets the user pass through
 * invalid intermediate states (an emptied field, "12.") while typing. Once
 * focus leaves, it snaps back to the last committed value.
 */
export function DraftInput({
  value,
  isValid,
  onCommit,
  onBlur,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  isValid: (text: string) => boolean;
  onCommit: (text: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const invalid = editing !== null && !isValid(editing);
  return (
    <Input
      {...props}
      value={editing ?? value}
      aria-invalid={invalid || undefined}
      onChange={(event) => {
        const text = event.target.value;
        setEditing(text);
        if (isValid(text)) onCommit(text);
      }}
      onBlur={(event) => {
        setEditing(null);
        onBlur?.(event);
      }}
    />
  );
}
