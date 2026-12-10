"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type EmailAutosaveContent = {
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText?: string | null;
};

export type EmailAutosaveCall<R extends { updatedAt: string }> = (input: {
  content: EmailAutosaveContent;
  expectedUpdatedAt: string;
  checkpoint: boolean;
  force: boolean;
}) => Promise<
  | { status: "saved"; record: R; versionNumber: number | null }
  | { status: "conflict"; record: R }
>;

export type EmailAutosaveState = "idle" | "pending" | "saving" | "saved" | "error" | "conflict";

/** Debounce between the last edit and the autosave request (docs: 1.5 s). */
export const EMAIL_AUTOSAVE_DELAY_MS = 1500;

/** Content the server accepts: autosave waits until name and subject are filled. */
export function autosaveReady(content: EmailAutosaveContent | null): boolean {
  return !!content && content.name.trim().length > 0 && content.subject.trim().length > 0;
}

/**
 * Debounced autosave with optimistic concurrency. A conflict stops autosaving
 * until the user reloads the stored record (`adopt`) or keeps theirs
 * (`keepMine`, a forced save).
 */
export function useEmailAutosave<R extends { updatedAt: string }>(options: {
  /** null disables autosave (e.g. an unsaved new template). */
  baseUpdatedAt: string | null;
  content: EmailAutosaveContent | null;
  save: EmailAutosaveCall<R>;
  onSaved?: (record: R, content: EmailAutosaveContent) => void;
}) {
  const { baseUpdatedAt, content, save, onSaved } = options;
  const [state, setState] = useState<EmailAutosaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [conflict, setConflict] = useState<R | null>(null);
  const [error, setError] = useState<string | null>(null);
  const updatedAt = useRef<string | null>(baseUpdatedAt);
  const lastSaved = useRef<string | null>(null);
  // Saves run one at a time: each reads the version the previous one
  // returned, so a save started mid-flight never sends a stale
  // `expectedUpdatedAt` and reports a conflict with the editor's own save.
  const inflight = useRef<Promise<unknown> | null>(null);
  /** Set by a conflict; only a forced save or adopting the stored record clears it. */
  const conflicted = useRef(false);
  const contentKey = content ? JSON.stringify(content) : null;
  const latest = useRef({ content, save, onSaved });
  useEffect(() => {
    latest.current = { content, save, onSaved };
  });

  // A new record (or a reload) resets the status (adjusting state during
  // render, as React recommends for prop changes) and the baseline refs.
  const [base, setBase] = useState(baseUpdatedAt);
  if (base !== baseUpdatedAt) {
    setBase(baseUpdatedAt);
    setState("idle");
    setConflict(null);
    setError(null);
  }
  useEffect(() => {
    updatedAt.current = baseUpdatedAt;
    lastSaved.current = null;
    conflicted.current = false;
  }, [baseUpdatedAt]);

  const runNow = useCallback(
    async (checkpoint: boolean, force: boolean) => {
      const current = latest.current.content;
      const expected = updatedAt.current;
      if (!current || !expected || !autosaveReady(current)) return null;
      if (conflicted.current && !force) return null;
      // A queued autosave whose content an earlier save already stored has nothing to do.
      if (!checkpoint && !force && lastSaved.current === JSON.stringify(current)) return null;
      setState("saving");
      try {
        const result = await latest.current.save({
          content: current,
          expectedUpdatedAt: expected,
          checkpoint,
          force,
        });
        if (result.status === "conflict") {
          conflicted.current = true;
          setConflict(result.record);
          setState("conflict");
          return result;
        }
        updatedAt.current = result.record.updatedAt;
        lastSaved.current = JSON.stringify(current);
        conflicted.current = false;
        setConflict(null);
        setError(null);
        setSavedAt(new Date());
        setState("saved");
        latest.current.onSaved?.(result.record, current);
        return result;
      } catch (err) {
        setError(err instanceof Error ? err.message : null);
        setState("error");
        throw err;
      }
    },
    [],
  );
  const run = useCallback(
    (checkpoint: boolean, force = false) => {
      const previous = inflight.current;
      const next = (async () => {
        if (previous) await previous.catch(() => undefined);
        return runNow(checkpoint, force);
      })();
      inflight.current = next;
      return next;
    },
    [runNow],
  );

  useEffect(() => {
    if (!contentKey || !updatedAt.current || state === "conflict") return;
    if (lastSaved.current === null) {
      // First render of this record: its loaded content is the baseline.
      lastSaved.current = contentKey;
      return;
    }
    if (lastSaved.current === contentKey) return;
    setState("pending");
    const timer = setTimeout(() => {
      void run(false).catch(() => undefined);
    }, EMAIL_AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // state is read only to pause during a conflict.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, run, state === "conflict"]);

  return {
    state,
    savedAt,
    conflict,
    error,
    /** Saves now; `checkpoint` records a version when content changed. */
    flush: (checkpoint: boolean) => run(checkpoint),
    /** Overwrites the stored record with the editor's content. */
    keepMine: () => run(true, true),
    /** Accepts the stored record after a conflict; the caller loads its content. */
    adopt: (record: R, content: EmailAutosaveContent) => {
      updatedAt.current = record.updatedAt;
      lastSaved.current = JSON.stringify(content);
      conflicted.current = false;
      setConflict(null);
      setState("idle");
    },
    /** After a restore or other server-side change, continue from `record`. */
    rebase: (record: R, content: EmailAutosaveContent) => {
      updatedAt.current = record.updatedAt;
      lastSaved.current = JSON.stringify(content);
      conflicted.current = false;
      setState("idle");
    },
  };
}
