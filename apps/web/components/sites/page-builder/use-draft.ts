import { useState } from "react";

/**
 * Local text for an input that only commits valid values. The draft resets
 * whenever the committed value changes from outside (undo, another control),
 * and `revert` drops an invalid draft on blur.
 */
export function useDraft(value: string) {
  const [state, setState] = useState({ draft: value, seen: value });
  let draft = state.draft;
  if (state.seen !== value) {
    setState({ draft: value, seen: value });
    draft = value;
  }
  return {
    draft,
    setDraft: (next: string) => setState({ draft: next, seen: value }),
    revert: () => setState({ draft: value, seen: value }),
  };
}
