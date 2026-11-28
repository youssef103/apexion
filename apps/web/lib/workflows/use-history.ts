"use client";

import { useCallback, useRef, useState } from "react";
import type { WorkflowDocument } from "@systemcraft/shared";

export type HistoryEntry = {
  document: WorkflowDocument;
  name: string;
  label: string;
  at: number;
};

const COALESCE_MS = 700;
const MAX_ENTRIES = 60;

/**
 * Local, in-memory edit history. Not persisted as versions — it only enables
 * undo/redo within this editing session. Remote reloads clear it explicitly.
 */
export function useHistory(initial: {
  document: WorkflowDocument;
  name: string;
}) {
  const [entries, setEntries] = useState<HistoryEntry[]>(() => [
    { ...initial, label: "Opened workflow", at: Date.now() },
  ]);
  const [index, setIndex] = useState(0);
  const lastPush = useRef<{ label: string; at: number } | null>(null);

  const push = useCallback(
    (label: string, document: WorkflowDocument, name: string) => {
      const now = Date.now();
      const last = lastPush.current;
      const coalesce =
        last && last.label === label && now - last.at < COALESCE_MS;
      lastPush.current = { label, at: now };
      setEntries((current) => {
        const kept = current.slice(0, index + 1);
        if (coalesce && kept.length > 1) {
          const next = [...kept];
          next[next.length - 1] = { label, document, name, at: now };
          return next;
        }
        const next = [...kept, { label, document, name, at: now }];
        return next.length > MAX_ENTRIES
          ? next.slice(next.length - MAX_ENTRIES)
          : next;
      });
      setIndex((current) => {
        const kept = current + 1;
        return Math.min(kept, MAX_ENTRIES - 1);
      });
    },
    [index],
  );

  const jumpTo = useCallback(
    (target: number) => {
      setIndex(Math.max(0, Math.min(target, entries.length - 1)));
      lastPush.current = null;
    },
    [entries.length],
  );

  const undo = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1));
    lastPush.current = null;
  }, []);

  const redo = useCallback(() => {
    setIndex((current) => Math.min(entries.length - 1, current + 1));
    lastPush.current = null;
  }, [entries.length]);

  const clear = useCallback(() => {
    setEntries([{ ...initial, label: "Opened workflow", at: Date.now() }]);
    setIndex(0);
    lastPush.current = null;
  }, [initial]);

  return {
    entries,
    index,
    current: entries[index] ?? entries[0]!,
    canUndo: index > 0,
    canRedo: index < entries.length - 1,
    undoCount: index,
    redoCount: Math.max(0, entries.length - 1 - index),
    push,
    undo,
    redo,
    jumpTo,
    clear,
  };
}

export function relativeTime(at: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - at) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
