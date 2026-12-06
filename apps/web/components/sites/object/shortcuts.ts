export type EditorShortcut = "save" | "undo" | "redo";

type KeyEventLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/** Map a key event to an editor command. Undo and redo are left to text fields. */
export function resolveShortcut(
  event: KeyEventLike,
  editingText: boolean,
): EditorShortcut | null {
  if ((!event.metaKey && !event.ctrlKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "s" && !event.shiftKey) return "save";
  if (editingText) return null;
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.shiftKey) return "redo";
  return null;
}

export function isTextEditingTarget(
  target: {
    tagName?: string;
    isContentEditable?: boolean;
    isInDialog?: boolean;
  } | null,
): boolean {
  if (!target) return false;
  if (target.isInDialog) return true;
  const tag = target.tagName?.toUpperCase();
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable === true
  );
}
