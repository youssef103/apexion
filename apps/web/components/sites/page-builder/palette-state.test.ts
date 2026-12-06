import assert from "node:assert/strict";
import test from "node:test";
import type { BuilderPage } from "../page-builder-blocks";
import {
  DEFAULT_PALETTE_STATE,
  MAX_RECENT,
  describePlacement,
  parsePaletteState,
  pushRecent,
  toggleCollapsed,
  visibleRecent,
} from "./palette-state";

const page: BuilderPage = {
  id: "p1",
  name: "Home",
  slug: "home",
  blocks: [],
  sections: [
    {
      id: "s1",
      name: "Section 1",
      columns: [{ id: "c1", blocks: [{ id: "b1", type: "text", content: "", settings: {} }] }],
    },
    { id: "s2", name: "Section 2", columns: [{ id: "c2", blocks: [] }] },
  ],
} as unknown as BuilderPage;

test("parsePaletteState falls back to defaults for missing or broken data", () => {
  assert.deepEqual(parsePaletteState(null), DEFAULT_PALETTE_STATE);
  assert.deepEqual(parsePaletteState("{nope"), DEFAULT_PALETTE_STATE);
  assert.deepEqual(parsePaletteState("42"), DEFAULT_PALETTE_STATE);
});

test("parsePaletteState keeps valid entries and drops malformed ones", () => {
  const state = parsePaletteState(
    JSON.stringify({
      collapsed: ["text", 5, "media"],
      recent: [{ kind: "block", id: "heading" }, { kind: "alien", id: "x" }, { kind: "section" }, null],
    }),
  );
  assert.deepEqual(state.collapsed, ["text", "media"]);
  assert.deepEqual(state.recent, [{ kind: "block", id: "heading" }]);
});

test("toggleCollapsed folds and unfolds a group", () => {
  const folded = toggleCollapsed({ collapsed: [], recent: [] }, "media");
  assert.deepEqual(folded.collapsed, ["media"]);
  assert.deepEqual(toggleCollapsed(folded, "media").collapsed, []);
});

test("pushRecent moves repeats to the front and caps the list", () => {
  let state = { collapsed: [], recent: [] } as ReturnType<typeof parsePaletteState>;
  for (const id of ["a", "b", "c", "d", "e"]) state = pushRecent(state, { kind: "block", id });
  assert.equal(state.recent.length, MAX_RECENT);
  assert.equal(state.recent[0]!.id, "e");
  state = pushRecent(state, { kind: "block", id: "c" });
  assert.deepEqual(
    state.recent.map((ref) => ref.id),
    ["c", "e", "d", "b"],
  );
  state = pushRecent(state, { kind: "section", id: "c" });
  assert.equal(state.recent[0]!.kind, "section");
  assert.equal(state.recent.length, MAX_RECENT);
});

test("visibleRecent filters by usability", () => {
  const recent = [
    { kind: "block", id: "form" },
    { kind: "block", id: "text" },
  ] as const;
  assert.deepEqual(
    visibleRecent(recent, (ref) => ref.id !== "form"),
    [{ kind: "block", id: "text" }],
  );
});

test("describePlacement: sections go after the selected section, else at the end", () => {
  assert.deepEqual(describePlacement(page, null, "section"), { kind: "endOfPage" });
  assert.deepEqual(
    describePlacement(page, { pageId: "p1", kind: "section", id: "s1" }, "section"),
    { kind: "afterSection", sectionName: "Section 1", sectionIndex: 0 },
  );
  assert.deepEqual(
    describePlacement(page, { pageId: "p1", kind: "block", id: "b1" }, "section"),
    { kind: "afterSection", sectionName: "Section 1", sectionIndex: 0 },
  );
  assert.deepEqual(
    describePlacement(page, { pageId: "p1", kind: "column", sectionId: "s2", id: "c2" }, "section"),
    { kind: "afterSection", sectionName: "Section 2", sectionIndex: 1 },
  );
});

test("describePlacement: elements land in the selected section, or the last one without a selection", () => {
  assert.deepEqual(describePlacement(page, { pageId: "p1", kind: "section", id: "s1" }, "block"), {
    kind: "inSection",
    sectionName: "Section 1",
  });
  assert.deepEqual(describePlacement(page, null, "block"), {
    kind: "inSection",
    sectionName: "Section 2",
  });
});

test("describePlacement handles flat pages and a missing page", () => {
  const flat = { ...page, sections: undefined } as BuilderPage;
  assert.deepEqual(describePlacement(flat, null, "block"), { kind: "toPage" });
  assert.deepEqual(describePlacement(flat, null, "section"), { kind: "endOfPage" });
  assert.deepEqual(describePlacement(null, null, "block"), { kind: "toPage" });
});
