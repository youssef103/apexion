"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  PALETTE_STORAGE_KEY,
  parsePaletteState,
  pushRecent,
  toggleCollapsed,
  type PaletteItemRef,
  type PaletteState,
} from "./palette-state";

/**
 * Per-browser palette memory (collapsed groups, recently used items). The raw
 * string lives in a tiny external store so server and first client render agree
 * (both see the defaults) and every palette instance stays in sync. Storage can
 * be blocked or full, so every access is guarded and the palette still works
 * without it.
 */

let cache: string | null | undefined;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  if (cache !== undefined) return cache;
  try {
    cache = window.localStorage.getItem(PALETTE_STORAGE_KEY);
  } catch {
    cache = null;
  }
  return cache;
}

function writeRaw(next: string) {
  cache = next;
  try {
    window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
  } catch {
    /* Keep the in-memory value for this session. */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== PALETTE_STORAGE_KEY && event.key !== null) return;
    cache = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePaletteState(): {
  state: PaletteState;
  toggleGroup: (group: string) => void;
  remember: (ref: PaletteItemRef) => void;
} {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const state = useMemo(() => parsePaletteState(raw), [raw]);
  const update = useCallback((change: (current: PaletteState) => PaletteState) => {
    writeRaw(JSON.stringify(change(parsePaletteState(readRaw()))));
  }, []);
  const toggleGroup = useCallback(
    (group: string) => update((current) => toggleCollapsed(current, group)),
    [update],
  );
  const remember = useCallback(
    (ref: PaletteItemRef) => update((current) => pushRecent(current, ref)),
    [update],
  );
  return { state, toggleGroup, remember };
}
