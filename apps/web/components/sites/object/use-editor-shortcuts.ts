"use client";

import { useEffect } from "react";
import { shouldGuardWorkflowNavigation } from "@/components/workflows/workflow-navigation-guard";
import { isTextEditingTarget, resolveShortcut } from "./shortcuts";

/** Ctrl/Cmd+S saves; Ctrl/Cmd+Z, Shift+Z and Y undo and redo outside text fields. */
export function useEditorShortcuts(handlers: {
  save: () => void;
  undo: () => void;
  redo: () => void;
}) {
  const { save, undo, redo } = handlers;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const shortcut = resolveShortcut(
        event,
        isTextEditingTarget({
          tagName: target?.tagName,
          isContentEditable: target?.isContentEditable,
          isInDialog:
            target !== null && target.closest('[role="dialog"]') !== null,
        }),
      );
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut === "save") save();
      else if (shortcut === "undo") undo();
      else redo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save, undo, redo]);
}

/** Warn before a reload, tab close or in-app link click would drop unsaved edits. */
export function useUnsavedGuard(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;
      shouldGuardWorkflowNavigation({
        event,
        anchor: {
          href: link.href,
          target: link.target,
          download: link.hasAttribute("download"),
        },
        currentHref: window.location.href,
        dirty,
        message,
        confirm: (text) => window.confirm(text),
      });
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, message]);
}
