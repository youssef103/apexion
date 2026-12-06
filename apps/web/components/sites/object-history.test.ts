import assert from "node:assert/strict";
import test from "node:test";
import {
  COALESCE_WINDOW_MS,
  HISTORY_LIMIT,
  canRedo,
  canUndo,
  commitHistory,
  createHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from "./object/history";

test("commit pushes the previous value and clears redo", () => {
  let state = createHistory("a");
  state = commitHistory(state, "b", 1000);
  assert.deepEqual(state.past, ["a"]);
  assert.equal(state.present, "b");
  state = undoHistory(state);
  assert.equal(state.present, "a");
  assert.ok(canRedo(state));
  state = commitHistory(state, "c", 5000);
  assert.deepEqual(state.future, []);
  assert.equal(canRedo(state), false);
});

test("rapid commits coalesce into one undo step", () => {
  let state = createHistory("a");
  state = commitHistory(state, "ab", 1000);
  state = commitHistory(state, "abc", 1000 + COALESCE_WINDOW_MS - 1);
  assert.deepEqual(state.past, ["a"]);
  state = commitHistory(state, "abcd", 1000 + COALESCE_WINDOW_MS * 4);
  assert.deepEqual(state.past, ["a", "abc"]);
  assert.equal(undoHistory(state).present, "abc");
});

test("a forced boundary keeps a completed translation separate from recent typing", () => {
  let state = createHistory("saved");
  state = commitHistory(state, "typed", 1000);
  state = commitHistory(
    state,
    "translated",
    1200,
    { forceBoundary: true },
  );
  assert.equal(undoHistory(state).present, "typed");
});

test("identical values are ignored and undo/redo are inverse", () => {
  let state = createHistory({ n: 1 });
  const same = commitHistory(state, state.present, 10);
  assert.equal(same, state);
  state = commitHistory(state, { n: 2 }, 10_000);
  const undone = undoHistory(state);
  assert.equal(undone.present.n, 1);
  assert.equal(redoHistory(undone).present.n, 2);
  assert.equal(undoHistory(createHistory(1)).present, 1);
  assert.equal(canUndo(createHistory(1)), false);
});

test("history is capped and replacePresent keeps the stack", () => {
  let state = createHistory(0);
  for (let i = 1; i <= HISTORY_LIMIT + 20; i += 1) {
    state = commitHistory(state, i, i * 10_000);
  }
  assert.equal(state.past.length, HISTORY_LIMIT);
  const replaced = replacePresent(state, -1);
  assert.equal(replaced.present, -1);
  assert.equal(replaced.past, state.past);
});

test("a commit right after undo starts a new step", () => {
  let state = createHistory("a");
  state = commitHistory(state, "b", 1000);
  state = commitHistory(state, "c", 20_000);
  state = undoHistory(state);
  state = commitHistory(state, "d", 20_100);
  assert.deepEqual(state.past, ["a", "b"]);
  assert.equal(state.present, "d");
});
