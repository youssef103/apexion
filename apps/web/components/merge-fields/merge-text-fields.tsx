"use client";

import { Input, Textarea } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { ComponentProps, Ref } from "react";
import { cn } from "@/lib/utils";
import { MergeFieldPicker } from "./merge-field-picker";
import { useMergeInsert } from "./use-merge-insert";

type Shared = {
  value: string;
  onValueChange: (value: string) => void;
  /** Hide the picker (the field still accepts typed tokens). */
  noPicker?: boolean;
};

/** Assigns a node to a ref object or callback ref. */
function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

function NoRoom({ show }: { show: boolean }) {
  const t = useTranslations("marketing");
  return (
    <p role="status" className="text-xs text-destructive empty:hidden">
      {show ? t("mergeFields.noRoom") : ""}
    </p>
  );
}

/** A text input with a merge field picker that inserts at the caret. */
export function MergeInput({
  value,
  onValueChange,
  noPicker,
  inputRef,
  className,
  maxLength,
  disabled,
  ...props
}: Shared & {
  inputRef?: Ref<HTMLInputElement>;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "ref">) {
  const { ref, insert, rejected } = useMergeInsert<HTMLInputElement>(
    value,
    onValueChange,
    maxLength,
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Input
          {...props}
          ref={(node) => {
            ref.current = node;
            assignRef(inputRef, node);
          }}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn(!noPicker && "pe-9 sm:pe-40", className)}
        />
        {noPicker ? null : (
          <MergeFieldPicker
            onPick={insert}
            returnFocusRef={ref}
            disabled={disabled}
            className="absolute end-1 top-1"
          />
        )}
      </div>
      <NoRoom show={rejected} />
    </div>
  );
}

/** A textarea with a merge field picker that inserts at the caret. */
export function MergeTextarea({
  value,
  onValueChange,
  noPicker,
  inputRef,
  className,
  maxLength,
  disabled,
  ...props
}: Shared & {
  inputRef?: Ref<HTMLTextAreaElement>;
} & Omit<ComponentProps<typeof Textarea>, "value" | "onChange" | "ref">) {
  const { ref, insert, rejected } = useMergeInsert<HTMLTextAreaElement>(
    value,
    onValueChange,
    maxLength,
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Textarea
          {...props}
          ref={(node) => {
            ref.current = node;
            assignRef(inputRef, node);
          }}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn(!noPicker && "pe-9 sm:pe-40", className)}
        />
        {noPicker ? null : (
          <MergeFieldPicker
            onPick={insert}
            returnFocusRef={ref}
            disabled={disabled}
            className="absolute end-1 top-1"
          />
        )}
      </div>
      <NoRoom show={rejected} />
    </div>
  );
}
