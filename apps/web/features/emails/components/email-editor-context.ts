"use client";

import type {
  EmailLeafBlockType,
  EmailTemplateBlock,
} from "@systemcraft/shared";
import { createContext, useContext } from "react";

/** Everything a block row needs to act on the document, without prop drilling. */
export type EmailEditorActions = {
  selectedId: string | null;
  /** True for the selected block and for a columns block holding the selection. */
  isOpen: (block: EmailTemplateBlock) => boolean;
  select: (id: string | null) => void;
  update: (id: string, patch: Partial<EmailTemplateBlock>) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  move: (id: string, delta: -1 | 1) => void;
  moveToCell: (id: string, delta: -1 | 1) => void;
  addToCell: (parentId: string, cell: number, type: EmailLeafBlockType) => void;
  setColumnCount: (id: string, count: 2 | 3) => void;
  /** Present only when saved blocks are available for this workspace. */
  saveAsBlock?: (id: string) => void;
};

/**
 * Stable focus anchors on a block row's controls. After a move or delete the
 * editor re-focuses one of these, because React moving or removing the focused
 * node would otherwise drop focus to the body.
 */
export type FocusPart =
  "header" | "up" | "down" | "cell-prev" | "cell-next" | "remove";

export function focusKey(id: string, part: FocusPart | "add"): string {
  return `${id}:${part}`;
}

export function focusSelector(id: string, part: FocusPart | "add"): string {
  return `[data-focus-key="${CSS.escape(focusKey(id, part))}"]:not(:disabled)`;
}

const EmailEditorContext = createContext<EmailEditorActions | null>(null);

export const EmailEditorProvider = EmailEditorContext.Provider;

export function useEmailEditor(): EmailEditorActions {
  const value = useContext(EmailEditorContext);
  if (!value) throw new Error("EmailEditorProvider is missing.");
  return value;
}
