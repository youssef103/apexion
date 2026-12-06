/**
 * Document-level undo/redo as a pure reducer. Rapid consecutive commits (for
 * example typing in a field) are coalesced into one undo step so a single Undo
 * reverts a burst of keystrokes instead of one character.
 */
export type HistoryState<T> = {
  past: T[];
  present: T;
  future: T[];
  /** Timestamp of the last commit that opened or extended an undo step. */
  lastCommitAt: number;
};

export const HISTORY_LIMIT = 50;
export const COALESCE_WINDOW_MS = 500;
export type HistoryCommitOptions = { forceBoundary?: boolean };

export function createHistory<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [], lastCommitAt: 0 };
}

export function commitHistory<T>(
  state: HistoryState<T>,
  next: T,
  now: number,
  options: HistoryCommitOptions = {},
): HistoryState<T> {
  if (Object.is(next, state.present)) return state;
  const coalesce =
    !options.forceBoundary &&
    state.past.length > 0 &&
    state.future.length === 0 &&
    now - state.lastCommitAt < COALESCE_WINDOW_MS;
  return {
    past: coalesce
      ? state.past
      : [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    lastCommitAt: now,
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  const previous = state.past[state.past.length - 1];
  if (state.past.length === 0 || previous === undefined) return state;
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
    lastCommitAt: 0,
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  const next = state.future[0];
  if (state.future.length === 0 || next === undefined) return state;
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: state.future.slice(1),
    lastCommitAt: 0,
  };
}

/** Swap the present value without touching the undo stack (adopting a saved copy). */
export function replacePresent<T>(
  state: HistoryState<T>,
  next: T,
): HistoryState<T> {
  return Object.is(next, state.present) ? state : { ...state, present: next };
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
