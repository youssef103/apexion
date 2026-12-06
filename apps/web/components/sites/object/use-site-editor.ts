"use client";

import { safe } from "@orpc/client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import type { SiteDocument, SiteObjectDetail } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import {
  canRedo,
  canUndo,
  commitHistory,
  createHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type HistoryState,
  type HistoryCommitOptions,
} from "./history";
import {
  AUTOSAVE_DELAY_MS,
  deriveSaveIndicator,
  errorMessage,
  isVersionConflict,
  shouldAutosave,
  type SaveIndicator,
  type SavePhase,
} from "./save-state";

type HistoryAction =
  | { type: "commit"; next: SiteDocument; now: number; options?: HistoryCommitOptions }
  | { type: "undo" }
  | { type: "redo" }
  /** Adopt the server's copy, but only if the draft is still the one that was sent. */
  | { type: "adopt"; from: SiteDocument; next: SiteDocument }
  | { type: "reset"; next: SiteDocument };

export function historyReducer(
  state: HistoryState<SiteDocument>,
  action: HistoryAction,
): HistoryState<SiteDocument> {
  switch (action.type) {
    case "commit":
      return commitHistory(state, action.next, action.now, action.options);
    case "undo":
      return undoHistory(state);
    case "redo":
      return redoHistory(state);
    case "adopt":
      return state.present === action.from
        ? replacePresent(state, action.next)
        : state;
    case "reset":
      return createHistory(action.next);
  }
}

type Baseline = {
  document: SiteDocument;
  name: string;
  updatedAt: string;
  version: number;
  publishedVersion: number | null;
};

export type EditorMessages = {
  nameRequired: string;
  saveFailed: string;
  publishFailed: string;
  conflict: string;
  published: string;
};

const AUTOSAVE_STORAGE_KEY = "sites.editor.autosave";

function readAutosavePreference(): boolean {
  try {
    return window.localStorage.getItem(AUTOSAVE_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/**
 * Owns the draft of one Sites object: undo/redo history, the saved baseline,
 * the optimistic version fence, autosave, conflict recovery and publish.
 *
 * The fence is the version this editor last saw from the server, not the
 * cached query data. A background refetch (window focus, another tab) must
 * never silently advance it, otherwise a stale tab would overwrite newer work.
 */
export function useSiteEditor({
  object,
  messages,
  autosaveAllowed,
}: {
  object: SiteObjectDetail;
  messages: EditorMessages;
  autosaveAllowed: boolean;
}) {
  const id = object.id;
  const queryClient = useQueryClient();
  const [history, dispatch] = useReducer(
    historyReducer,
    object.document,
    createHistory,
  );
  const [name, setName] = useState(object.name);
  const [baseline, setBaseline] = useState<Baseline>({
    document: object.document,
    name: object.name,
    updatedAt: object.updatedAt,
    version: object.version,
    publishedVersion: object.publishedVersion,
  });
  const [phase, setPhase] = useState<SavePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [autosave, setAutosaveState] = useState(true);
  const [failedSnapshot, setFailedSnapshot] = useState<{
    document: SiteDocument;
    name: string;
  } | null>(null);

  const draft = history.present;
  const dirty = draft !== baseline.document || name !== baseline.name;

  const versionRef = useRef(object.version);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const latest = useRef({ draft, name, dirty });
  useEffect(() => {
    latest.current = { draft, name, dirty };
  });
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  });

  // Restore the autosave preference after hydration (localStorage is client only).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- external store read after mount
    setAutosaveState(readAutosavePreference());
  }, []);

  const setAutosave = useCallback((next: boolean) => {
    setAutosaveState(next);
    try {
      window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, next ? "on" : "off");
    } catch {
      // The preference simply is not remembered.
    }
  }, []);

  const commit = useCallback((next: SiteDocument, options?: HistoryCommitOptions) => {
    dispatch({ type: "commit", next, now: Date.now(), options });
  }, []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);

  const adoptServerCopy = useCallback(
    (saved: SiteObjectDetail) => {
      versionRef.current = saved.version;
      queryClient.setQueryData(orpc.sites.get.queryKey({ input: { id } }), saved);
    },
    [id, queryClient],
  );

  const run = useCallback(
    async (overrideVersion?: number): Promise<boolean> => {
      const snapshot = latest.current;
      if (!snapshot.dirty) return true;
      if (!snapshot.name.trim()) {
        setError(messagesRef.current.nameRequired);
        setPhase("error");
        setFailedSnapshot({ document: snapshot.draft, name: snapshot.name });
        return false;
      }
      setPhase("saving");
      setError(null);
      const [err, saved] = await safe(
        client.sites.update({
          id,
          name: snapshot.name,
          document: snapshot.draft,
          expectedVersion: overrideVersion ?? versionRef.current,
        }),
      );
      if (err || !saved) {
        if (isVersionConflict(err)) {
          setPhase("conflict");
          setError(messagesRef.current.conflict);
        } else {
          setPhase("error");
          setError(errorMessage(err, messagesRef.current.saveFailed));
          setFailedSnapshot({ document: snapshot.draft, name: snapshot.name });
        }
        return false;
      }
      adoptServerCopy(saved);
      setBaseline((current) => ({
        ...current,
        document: saved.document,
        name: saved.name,
        updatedAt: saved.updatedAt,
        version: saved.version,
        publishedVersion: saved.publishedVersion,
      }));
      dispatch({ type: "adopt", from: snapshot.draft, next: saved.document });
      setName((current) => (current === snapshot.name ? saved.name : current));
      setFailedSnapshot(null);
      setPhase("idle");
      void queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      return true;
    },
    [adoptServerCopy, id, queryClient],
  );

  const save = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const pending = run().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = pending;
    return pending;
  }, [run]);

  const failedForCurrent =
    failedSnapshot !== null &&
    failedSnapshot.document === draft &&
    failedSnapshot.name === name;

  useEffect(() => {
    if (
      !shouldAutosave({
        enabled: autosave && autosaveAllowed,
        dirty,
        phase,
        nameValid: name.trim().length > 0,
        failedSnapshot: failedForCurrent,
      })
    ) {
      return;
    }
    const timer = window.setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [autosave, autosaveAllowed, dirty, draft, name, phase, failedForCurrent, save]);

  const publish = useCallback(async (): Promise<boolean> => {
    if (publishing) return false;
    setPublishing(true);
    try {
      if (!(await save())) return false;
      const [err, summary] = await safe(
        client.sites.publish({ id, expectedVersion: versionRef.current }),
      );
      if (err || !summary) {
        if (isVersionConflict(err)) {
          setPhase("conflict");
          setError(messagesRef.current.conflict);
        } else {
          const message = errorMessage(err, messagesRef.current.publishFailed);
          setError(message);
          toast.error(message);
        }
        return false;
      }
      versionRef.current = summary.version;
      setError(null);
      setBaseline((current) => ({
        ...current,
        version: summary.version,
        publishedVersion: summary.publishedVersion,
      }));
      queryClient.setQueryData(
        orpc.sites.get.queryKey({ input: { id } }),
        (current: SiteObjectDetail | undefined) =>
          current ? { ...current, ...summary } : current,
      );
      void queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      toast.success(messagesRef.current.published);
      return true;
    } finally {
      setPublishing(false);
    }
  }, [id, publishing, queryClient, save]);

  const [resolving, setResolving] = useState(false);

  /** Drop local edits and load what is on the server. */
  const loadLatest = useCallback(async () => {
    setResolving(true);
    const [err, latestObject] = await safe(client.sites.get({ id }));
    setResolving(false);
    if (err || !latestObject) {
      setError(errorMessage(err, messagesRef.current.saveFailed));
      return;
    }
    adoptServerCopy(latestObject);
    dispatch({ type: "reset", next: latestObject.document });
    setName(latestObject.name);
    setBaseline({
      document: latestObject.document,
      name: latestObject.name,
      updatedAt: latestObject.updatedAt,
      version: latestObject.version,
      publishedVersion: latestObject.publishedVersion,
    });
    setFailedSnapshot(null);
    setError(null);
    setPhase("idle");
  }, [adoptServerCopy, id]);

  /** Keep local edits and write them on top of the server's newest version. */
  const overwrite = useCallback(async () => {
    setResolving(true);
    const [err, latestObject] = await safe(client.sites.get({ id }));
    if (err || !latestObject) {
      setResolving(false);
      setError(errorMessage(err, messagesRef.current.saveFailed));
      return;
    }
    versionRef.current = latestObject.version;
    setBaseline((current) => ({
      ...current,
      version: latestObject.version,
      publishedVersion: latestObject.publishedVersion,
    }));
    const pending = run(latestObject.version).finally(() => {
      inFlight.current = null;
    });
    inFlight.current = pending;
    await pending;
    setResolving(false);
  }, [id, run]);

  const indicator: SaveIndicator = deriveSaveIndicator({ phase, dirty });
  const publishState: "draft" | "live" | "changed" =
    baseline.publishedVersion === null
      ? "draft"
      : dirty || baseline.publishedVersion !== baseline.version
        ? "changed"
        : "live";

  return {
    name,
    setName,
    draft,
    commit,
    undo,
    redo,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    dirty,
    phase,
    indicator,
    error,
    savedAt: baseline.updatedAt,
    publishedVersion: baseline.publishedVersion,
    publishState,
    publishing,
    save,
    publish,
    autosave,
    setAutosave,
    resolving,
    loadLatest,
    overwrite,
  };
}
