"use client";

import type { MergeCatalogItem } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  filterMergeSuggestions,
  findMergeTrigger,
  type MergeTrigger,
} from "./merge-trigger";
import { useMergeCatalog } from "./use-merge-catalog";

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * The field list that opens when someone types `{{` in a text field and
 * narrows as they keep typing. Arrow keys move, Enter or Tab inserts, Escape
 * closes; the list never takes focus from the field.
 */
export function useMergeSuggest<T extends Field>({
  ref,
  value,
  onValueChange,
  maxLength,
  disabled,
}: {
  ref: RefObject<T | null>;
  value: string;
  onValueChange: (value: string) => void;
  maxLength?: number | undefined;
  disabled?: boolean | undefined;
}) {
  const t = useTranslations("marketing");
  const catalog = useMergeCatalog();
  const listId = useId();
  const [trigger, setTrigger] = useState<MergeTrigger | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const pendingCaret = useRef<number | null>(null);

  const labelOf = useCallback(
    (item: MergeCatalogItem) =>
      item.labelKey ? t(`mergeFields.contact.${item.labelKey}`) : item.label,
    [t],
  );

  const suggestions = useMemo(
    () =>
      trigger
        ? filterMergeSuggestions(catalog.groups, trigger.query, labelOf)
        : [],
    [catalog.groups, trigger, labelOf],
  );
  const open =
    !disabled &&
    trigger !== null &&
    trigger.start !== dismissed &&
    suggestions.length > 0;
  const activeIndex = Math.min(active, Math.max(suggestions.length - 1, 0));
  const optionId = (index: number) => `${listId}-option-${index}`;

  /** Re-reads the caret; call after the value or the selection changed. */
  const refresh = useCallback(() => {
    const element = ref.current;
    const caret = element?.selectionStart ?? null;
    if (!element || caret === null || element.selectionEnd !== caret) {
      setTrigger(null);
      return;
    }
    setTrigger((current) => {
      const next = findMergeTrigger(element.value, caret);
      if (next?.start !== current?.start || next?.query !== current?.query) {
        setActive(0);
      }
      return next;
    });
  }, [ref]);

  function close() {
    setTrigger(null);
    setDismissed(null);
  }

  function select(index: number) {
    const chosen = suggestions[index];
    if (!trigger || !chosen) return;
    const next =
      value.slice(0, trigger.start) +
      chosen.item.token +
      value.slice(trigger.end);
    if (maxLength !== undefined && next.length > maxLength) return;
    pendingCaret.current = trigger.start + chosen.item.token.length;
    onValueChange(next);
    close();
  }

  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    const element = ref.current;
    if (caret === null || !element) return;
    pendingCaret.current = null;
    try {
      element.setSelectionRange(caret, caret);
    } catch {
      // Input types without a selection keep the default.
    }
  });

  function move(next: number) {
    const index = (next + suggestions.length) % suggestions.length;
    setActive(index);
    document
      .getElementById(optionId(index))
      ?.scrollIntoView({ block: "nearest" });
  }

  /** Returns true when the key was used by the list (the caller must stop there). */
  function onKeyDown(event: KeyboardEvent<T>): boolean {
    if (!open || event.nativeEvent.isComposing) return false;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(activeIndex + 1);
        return true;
      case "ArrowUp":
        event.preventDefault();
        move(activeIndex - 1);
        return true;
      case "Enter":
      case "Tab":
        if (event.shiftKey || event.ctrlKey || event.metaKey) return false;
        event.preventDefault();
        select(activeIndex);
        return true;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setDismissed(trigger?.start ?? null);
        return true;
      default:
        return false;
    }
  }

  return {
    open,
    suggestions,
    activeIndex,
    listId,
    optionId,
    setActive,
    select,
    onKeyDown,
    refresh,
    close,
    /** Spread on the field: keeps the list in step with the caret and announces it. */
    fieldProps: {
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? optionId(activeIndex) : undefined,
      onKeyUp: refresh,
      onClick: refresh,
      onBlur: close,
    },
  };
}

/** What the list needs; free of the field type, so input and textarea both fit. */
export type MergeSuggest = Pick<
  ReturnType<typeof useMergeSuggest>,
  | "open"
  | "suggestions"
  | "activeIndex"
  | "listId"
  | "optionId"
  | "setActive"
  | "select"
>;
