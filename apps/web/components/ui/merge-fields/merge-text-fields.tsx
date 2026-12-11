"use client";

import { Input, Textarea } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { ComponentProps, Ref } from "react";
import { cn } from "@/lib/utils";
import { MergeFieldPicker } from "./merge-field-picker";
import { MergeSuggestList } from "./merge-suggest-list";
import { useMergeInsert } from "./use-merge-insert";
import { useMergeSuggest } from "./use-merge-suggest";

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
  onKeyDown,
  onKeyUp,
  onClick,
  onBlur,
  ...props
}: Shared & {
  inputRef?: Ref<HTMLInputElement>;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "ref">) {
  const { ref, insert, rejected } = useMergeInsert<HTMLInputElement>(
    value,
    onValueChange,
    maxLength,
  );
  const suggest = useMergeSuggest<HTMLInputElement>({
    ref,
    value,
    onValueChange,
    maxLength,
    disabled,
  });
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Input
          {...props}
          {...suggest.fieldProps}
          ref={(node) => {
            ref.current = node;
            assignRef(inputRef, node);
          }}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => {
            onValueChange(event.target.value);
            suggest.refresh();
          }}
          onKeyDown={(event) => {
            if (!suggest.onKeyDown(event)) onKeyDown?.(event);
          }}
          onKeyUp={(event) => {
            suggest.fieldProps.onKeyUp();
            onKeyUp?.(event);
          }}
          onClick={(event) => {
            suggest.fieldProps.onClick();
            onClick?.(event);
          }}
          onBlur={(event) => {
            suggest.fieldProps.onBlur();
            onBlur?.(event);
          }}
          className={cn(!noPicker && "pe-9 sm:pe-40", className)}
        />
        <MergeSuggestList suggest={suggest} />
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
  onKeyDown,
  onKeyUp,
  onClick,
  onBlur,
  ...props
}: Shared & {
  inputRef?: Ref<HTMLTextAreaElement>;
} & Omit<ComponentProps<typeof Textarea>, "value" | "onChange" | "ref">) {
  const { ref, insert, rejected } = useMergeInsert<HTMLTextAreaElement>(
    value,
    onValueChange,
    maxLength,
  );
  const suggest = useMergeSuggest<HTMLTextAreaElement>({
    ref,
    value,
    onValueChange,
    maxLength,
    disabled,
  });
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Textarea
          {...props}
          {...suggest.fieldProps}
          ref={(node) => {
            ref.current = node;
            assignRef(inputRef, node);
          }}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => {
            onValueChange(event.target.value);
            suggest.refresh();
          }}
          onKeyDown={(event) => {
            if (!suggest.onKeyDown(event)) onKeyDown?.(event);
          }}
          onKeyUp={(event) => {
            suggest.fieldProps.onKeyUp();
            onKeyUp?.(event);
          }}
          onClick={(event) => {
            suggest.fieldProps.onClick();
            onClick?.(event);
          }}
          onBlur={(event) => {
            suggest.fieldProps.onBlur();
            onBlur?.(event);
          }}
          className={cn(!noPicker && "pe-9 sm:pe-40", className)}
        />
        <MergeSuggestList suggest={suggest} />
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
