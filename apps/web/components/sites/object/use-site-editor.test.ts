import assert from "node:assert/strict";
import test, { mock } from "node:test";
import type { SiteDocument } from "@systemcraft/shared";

// The hook module pulls in the oRPC client and toasts; only the reducer is
// under test, so those imports are stubbed.
mock.module("@/lib/orpc/client", {
  namedExports: { client: {}, orpc: {} },
});
mock.module("sonner", { namedExports: { toast: {} } });
mock.module("@orpc/client", { namedExports: { safe: () => null } });
mock.module("@tanstack/react-query", {
  namedExports: { useQueryClient: () => ({}) },
});

const { historyReducer } = await import("./use-site-editor.ts");
const { createHistory } = await import("./history.ts");

const doc = (name: string) =>
  ({
    kind: "websites",
    version: 1,
    settings: {},
    pages: [],
    name,
  }) as never as SiteDocument;
const A = doc("A");
const B = doc("B");
const C = doc("C");
const FAR = 10_000; // beyond the coalesce window: each commit is its own undo step

test("adopt keeps a newer draft when the save was sent from an older one", () => {
  let state = createHistory(doc("base"));
  state = historyReducer(state, { type: "commit", next: A, now: FAR });
  // Save starts from snapshot A; the user keeps typing and reaches B.
  state = historyReducer(state, { type: "commit", next: B, now: FAR * 2 });
  const adopted = historyReducer(state, { type: "adopt", from: A, next: C });
  assert.equal(adopted, state, "the server copy must not clobber newer edits");
  assert.equal(adopted.present, B);
});

test("adopt replaces the draft when it is still the one that was saved, keeping undo", () => {
  let state = createHistory(doc("base"));
  state = historyReducer(state, { type: "commit", next: A, now: FAR });
  state = historyReducer(state, { type: "commit", next: B, now: FAR * 2 });
  const adopted = historyReducer(state, { type: "adopt", from: B, next: C });
  assert.equal(adopted.present, C);
  assert.deepEqual(adopted.past, state.past, "the undo stack is untouched");
  const undone = historyReducer(adopted, { type: "undo" });
  assert.equal(undone.present, A);
});

test("reset starts a fresh history from the given document", () => {
  let state = createHistory(A);
  state = historyReducer(state, { type: "commit", next: B, now: FAR });
  const reset = historyReducer(state, { type: "reset", next: C });
  assert.equal(reset.present, C);
  assert.deepEqual(reset.past, []);
  assert.deepEqual(reset.future, []);
});
