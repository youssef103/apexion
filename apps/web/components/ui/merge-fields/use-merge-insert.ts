"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { insertAtRange } from "./insert-at-range";

/**
 * Inserts a merge token at the caret of a controlled text field. The field's
 * selection survives it losing focus (the picker lives in a popover), so the
 * token lands where the person last had the caret; afterwards the caret is
 * restored just after the token. `rejected` is true when the token would not
 * fit under `maxLength`: nothing is inserted rather than cutting a token.
 */
export function useMergeInsert<
  T extends HTMLInputElement | HTMLTextAreaElement,
>(value: string, onValueChange: (value: string) => void, maxLength?: number) {
  const ref = useRef<T>(null);
  const pendingCaret = useRef<number | null>(null);
  const [rejected, setRejected] = useState(false);

  const insert = useCallback(
    (token: string) => {
      const element = ref.current;
      const result = insertAtRange(
        value,
        {
          start: element?.selectionStart ?? null,
          end: element?.selectionEnd ?? null,
        },
        token,
        maxLength,
      );
      if (!result) {
        setRejected(true);
        return;
      }
      setRejected(false);
      pendingCaret.current = result.caret;
      onValueChange(result.value);
    },
    [value, onValueChange, maxLength],
  );

  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    const element = ref.current;
    if (caret === null || !element) return;
    pendingCaret.current = null;
    try {
      element.setSelectionRange(caret, caret);
    } catch {
      // Input types without a selection (email, number) keep the default.
    }
  });

  return { ref, insert, rejected };
}
