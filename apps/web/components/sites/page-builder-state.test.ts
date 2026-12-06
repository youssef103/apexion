import assert from "node:assert/strict";
import test from "node:test";
import type { BuilderBlock, BuilderPage } from "./page-builder-blocks";
import {
  adjacentLayerKey,
  breadcrumbPath,
  buildLayerRows,
  columnSlots,
  copyBlock,
  copySection,
  createSection,
  ensureSections,
  insertBlocksInPage,
  insertSectionsAt,
  moveBlockBy,
  moveBlockInPage,
  moveSectionBy,
  moveSectionTo,
  pasteClipboard,
  patchSettings,
  reidSection,
  selectionExists,
  slugify,
  updateSection,
  validatePageSlug,
} from "./page-builder-state";

const block = (id: string, type: BuilderBlock["type"] = "text", settings: Record<string, string> = {}): BuilderBlock => ({
  id,
  type,
  content: `content ${id}`,
  settings,
});

function sectionPage(): BuilderPage {
  return {
    id: "p1",
    name: "Home",
    slug: "home",
    blocks: [],
    seo: { title: "", description: "" },
    sections: [
      {
        id: "s1",
        name: "Hero",
        settings: {},
        columns: [
          { id: "c1", blocks: [block("a"), block("b", "heading")] },
          { id: "c2", blocks: [block("c")] },
        ],
      },
      { id: "s2", name: "Footer", settings: { background: "#111111" }, columns: [{ id: "c3", blocks: [] }] },
    ],
  };
}

const flatPage = (): BuilderPage => ({
  id: "p2",
  name: "Flat",
  slug: "flat",
  blocks: [block("x"), block("y"), block("z")],
  seo: { title: "", description: "" },
});

const ids = (page: BuilderPage) => page.sections!.flatMap((s) => s.columns.map((c) => c.blocks.map((b) => b.id)));
let counter = 0;
const nextId = () => `n${++counter}`;

test("flat pages convert to one section and stay as they are when already sections", () => {
  const converted = ensureSections(flatPage(), "Section 1", nextId);
  assert.equal(converted.sections!.length, 1);
  assert.deepEqual(converted.sections![0]!.columns[0]!.blocks.map((b) => b.id), ["x", "y", "z"]);
  const page = sectionPage();
  assert.equal(ensureSections(page, "S"), page);
});

test("sections insert at an index and convert flat pages", () => {
  const added = createSection("New", 2, nextId);
  assert.equal(added.columns.length, 2);
  const at = insertSectionsAt(sectionPage(), [added], 1, "S", nextId);
  assert.deepEqual(at.sections!.map((s) => s.id), ["s1", added.id, "s2"]);
  const end = insertSectionsAt(sectionPage(), [added], undefined, "S", nextId);
  assert.equal(end.sections![2]!.id, added.id);
  const fromFlat = insertSectionsAt(flatPage(), [added], undefined, "First", nextId);
  assert.equal(fromFlat.sections!.length, 2);
  assert.equal(fromFlat.sections![0]!.name, "First");
});

test("sections move to an index or by a step, clamped", () => {
  const page = sectionPage();
  assert.deepEqual(moveSectionTo(page, "s2", 0).sections!.map((s) => s.id), ["s2", "s1"]);
  assert.deepEqual(moveSectionBy(page, "s1", 1).sections!.map((s) => s.id), ["s2", "s1"]);
  assert.equal(moveSectionBy(page, "s1", -1), page);
  assert.equal(moveSectionBy(page, "missing", 1), page);
});

test("updating a section keeps every other section's identity", () => {
  const page = sectionPage();
  const next = updateSection(page, "s2", (section) => ({ ...section, name: "End" }));
  assert.equal(next.sections![0], page.sections![0]);
  assert.equal(next.sections![1]!.name, "End");
  assert.equal(updateSection(page, "s2", (section) => section), page);
});

test("patching settings removes empty values", () => {
  assert.deepEqual(patchSettings({ a: "1", b: "2" }, { a: undefined, b: "", c: "3" }), { c: "3" });
});

test("blocks insert at a column index, at the column end, or in the flat list", () => {
  const page = sectionPage();
  const middle = insertBlocksInPage(page, [block("new")], { sectionId: "s1", columnId: "c1", index: 1 });
  assert.deepEqual(ids(middle)[0], ["a", "new", "b"]);
  const end = insertBlocksInPage(page, [block("new")], { sectionId: "s1", columnId: "c2" });
  assert.deepEqual(ids(end)[1], ["c", "new"]);
  const fallback = insertBlocksInPage(page, [block("new")], { sectionId: "s9", columnId: "gone" });
  assert.deepEqual(ids(fallback)[0], ["a", "b", "new"]);
  const flat = insertBlocksInPage(flatPage(), [block("n1"), block("n2")], { index: 1 });
  assert.deepEqual(flat.blocks.map((b) => b.id), ["x", "n1", "n2", "y", "z"]);
  assert.equal(insertBlocksInPage(page, []), page);
});

test("blocks move across columns and sections with a final index", () => {
  const page = sectionPage();
  const across = moveBlockInPage(page, "a", { sectionId: "s1", columnId: "c2", index: 0 });
  assert.deepEqual(ids(across).slice(0, 2), [["b"], ["a", "c"]]);
  const toEmpty = moveBlockInPage(page, "c", { sectionId: "s2", columnId: "c3" });
  assert.deepEqual(ids(toEmpty), [["a", "b"], [], ["c"]]);
  const within = moveBlockInPage(page, "a", { sectionId: "s1", columnId: "c1", index: 1 });
  assert.deepEqual(ids(within)[0], ["b", "a"]);
  const flat = moveBlockInPage(flatPage(), "x", { index: 2 });
  assert.deepEqual(flat.blocks.map((b) => b.id), ["y", "z", "x"]);
  assert.equal(moveBlockInPage(page, "missing", { sectionId: "s1", columnId: "c1" }), page);
});

test("moving a block by a step reorders in place and crosses column and section edges", () => {
  const page = sectionPage();
  assert.deepEqual(ids(moveBlockBy(page, "a", 1))[0], ["b", "a"]);
  assert.deepEqual(ids(moveBlockBy(page, "b", -1))[0], ["b", "a"]);
  // Bottom of column 1 goes to the top of column 2.
  assert.deepEqual(ids(moveBlockBy(page, "b", 1)).slice(0, 2), [["a"], ["b", "c"]]);
  // Top of column 2 goes to the end of column 1.
  assert.deepEqual(ids(moveBlockBy(page, "c", -1)).slice(0, 2), [["a", "b", "c"], []]);
  // Bottom of the last non-empty column moves into the next section.
  assert.deepEqual(ids(moveBlockBy(page, "c", 1)), [["a", "b"], [], ["c"]]);
  // First block of the first column and last of the last column stay put.
  assert.equal(moveBlockBy(page, "a", -1), page);
  const last = moveBlockBy(page, "c", 1);
  assert.equal(moveBlockBy(last, "c", 1), last);
  assert.deepEqual(moveBlockBy(flatPage(), "x", 1).blocks.map((b) => b.id), ["y", "x", "z"]);
  assert.equal(moveBlockBy(flatPage(), "x", -1).blocks[0]!.id, "x");
});

test("column slots list every column in reading order", () => {
  assert.deepEqual(columnSlots(sectionPage()).map((slot) => slot.columnId), ["c1", "c2", "c3"]);
  assert.deepEqual(columnSlots(flatPage()), []);
});

test("copy and paste re-ids blocks, never aliases the original, and lands after the anchor", () => {
  const page = sectionPage();
  const copied = copyBlock(page, "a");
  assert.ok(copied && copied.kind === "blocks");
  const withSettings = copyBlock({ ...page, sections: [{ ...page.sections![0]!, columns: [{ id: "c1", blocks: [block("a", "text", { color: "#111111" })] }] }] }, "a");
  assert.ok(withSettings && withSettings.kind === "blocks");
  const result = pasteClipboard(page, copied!, { kind: "block", blockId: "a" }, "S", nextId);
  const first = result.page.sections![0]!.columns[0]!.blocks;
  assert.equal(first.length, 3);
  assert.equal(first[0]!.id, "a");
  assert.notEqual(first[1]!.id, "a");
  assert.equal(first[1]!.content, "content a");
  assert.equal(result.selected?.id, first[1]!.id);
  assert.notEqual(first[1]!.settings, copied!.kind === "blocks" ? copied!.blocks[0]!.settings : null);
  // Pasting twice yields two different ids.
  const again = pasteClipboard(result.page, copied!, { kind: "block", blockId: "a" }, "S", nextId);
  const all = again.page.sections!.flatMap((s) => s.columns.flatMap((c) => c.blocks.map((b) => b.id)));
  assert.equal(new Set(all).size, all.length);
});

test("pasting into a column, a section, nothing, and a flat page", () => {
  const page = sectionPage();
  const copied = copyBlock(page, "a")!;
  assert.deepEqual(
    ids(pasteClipboard(page, copied, { kind: "column", sectionId: "s1", columnId: "c2" }, "S", nextId).page)[1]!.length,
    2,
  );
  assert.equal(
    ids(pasteClipboard(page, copied, { kind: "section", sectionId: "s2" }, "S", nextId).page)[2]!.length,
    1,
  );
  assert.equal(ids(pasteClipboard(page, copied, null, "S", nextId).page)[2]!.length, 1);
  const flat = pasteClipboard(flatPage(), copyBlock(flatPage(), "x")!, { kind: "block", blockId: "x" }, "S", nextId);
  assert.deepEqual(flat.page.blocks.map((b) => b.id).length, 4);
  assert.equal(flat.page.blocks[0]!.id, "x");
});

test("pasting a section re-ids the section, its columns and blocks, after the anchor", () => {
  const page = sectionPage();
  const copied = copySection(page, "s1")!;
  const result = pasteClipboard(page, copied, { kind: "section", sectionId: "s1" }, "S", nextId);
  const sections = result.page.sections!;
  assert.equal(sections.length, 3);
  assert.equal(sections[1]!.id, result.selected?.id);
  const original = new Set(["s1", "c1", "c2", "a", "b", "c"]);
  assert.ok(![sections[1]!.id, ...sections[1]!.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)])].some((id) => original.has(id)));
  assert.equal(sections[1]!.columns[0]!.blocks.length, 2);
  // Pasting from a block anchor puts the copy after that block's section.
  const fromBlock = pasteClipboard(page, copied, { kind: "block", blockId: "c" }, "S", nextId);
  assert.equal(fromBlock.page.sections![1]!.name, "Hero");
  assert.equal(copySection(page, "missing"), null);
  assert.equal(copyBlock(page, "missing"), null);
  assert.equal(reidSection(page.sections![0]!, nextId).columns[0]!.blocks[0]!.content, "content a");
});

test("breadcrumbs follow page, section, column and block", () => {
  const page = sectionPage();
  const labels = { column: (n: number) => `Column ${n}`, block: (b: BuilderBlock) => b.type };
  assert.deepEqual(breadcrumbPath(page, null, labels).map((c) => c.label), ["Home"]);
  assert.deepEqual(
    breadcrumbPath(page, { pageId: "p1", kind: "block", id: "c" }, labels).map((c) => [c.kind, c.label]),
    [["page", "Home"], ["section", "Hero"], ["column", "Column 2"], ["block", "text"]],
  );
  assert.deepEqual(
    breadcrumbPath(page, { pageId: "p1", kind: "section", id: "s2" }, labels).map((c) => c.label),
    ["Home", "Footer"],
  );
  assert.deepEqual(
    breadcrumbPath(page, { pageId: "p1", kind: "column", sectionId: "s1", id: "c2" }, labels).map((c) => c.label),
    ["Home", "Hero", "Column 2"],
  );
  assert.deepEqual(
    breadcrumbPath(flatPage(), { pageId: "p2", kind: "block", id: "y" }, labels).map((c) => c.kind),
    ["page", "block"],
  );
  assert.equal(breadcrumbPath(page, { pageId: "other", kind: "block", id: "a" }, labels).length, 1);
  assert.equal(breadcrumbPath(page, { pageId: "p1", kind: "block", id: "nope" }, labels).length, 1);
});

test("selection validity follows the page content", () => {
  const page = sectionPage();
  assert.equal(selectionExists(page, { pageId: "p1", kind: "block", id: "a" }), true);
  assert.equal(selectionExists(page, { pageId: "p1", kind: "block", id: "zz" }), false);
  assert.equal(selectionExists(page, { pageId: "p1", kind: "section", id: "s2" }), true);
  assert.equal(selectionExists(page, { pageId: "p1", kind: "column", sectionId: "s1", id: "c2" }), true);
  assert.equal(selectionExists(page, { pageId: "p1", kind: "column", sectionId: "s2", id: "c2" }), false);
  assert.equal(selectionExists(page, { pageId: "other", kind: "section", id: "s1" }), false);
  assert.equal(selectionExists(page, null), false);
});

const layerLabels = { column: (n: number) => `Column ${n}`, block: (type: string) => type };

test("layer rows list sections, columns and blocks and honour collapsing", () => {
  const page = sectionPage();
  const rows = buildLayerRows(page, { breakpoint: "base", labels: layerLabels });
  assert.deepEqual(
    rows.map((row) => row.key),
    ["section:s1", "column:c1", "block:a", "block:b", "column:c2", "block:c", "section:s2", "column:c3"],
  );
  assert.deepEqual(rows.map((row) => row.depth), [0, 1, 2, 2, 1, 2, 0, 1]);
  const collapsed = buildLayerRows(page, {
    breakpoint: "base",
    collapsed: new Set(["section:s1", "column:c3"]),
    labels: layerLabels,
  });
  assert.deepEqual(collapsed.map((row) => row.key), ["section:s1", "section:s2", "column:c3"]);
});

test("layer search keeps matches with their ancestors and ignores collapsing", () => {
  const page = sectionPage();
  const rows = buildLayerRows(page, {
    query: "heading",
    breakpoint: "base",
    collapsed: new Set(["section:s1"]),
    labels: layerLabels,
  });
  assert.deepEqual(rows.map((row) => row.key), ["section:s1", "column:c1", "block:b"]);
  const bySection = buildLayerRows(page, { query: "foot", breakpoint: "base", labels: layerLabels });
  assert.deepEqual(bySection.map((row) => row.key), ["section:s2", "column:c3"]);
  assert.deepEqual(buildLayerRows(page, { query: "zzz", breakpoint: "base", labels: layerLabels }), []);
});

test("layer rows reflect hidden and locked state for the current breakpoint, and custom names", () => {
  const page = sectionPage();
  page.sections![0]!.columns[0]!.blocks[0] = block("a", "text", { "tablet.hidden": "1", locked: "1", layerName: "Intro" });
  const tablet = buildLayerRows(page, { breakpoint: "tablet", labels: layerLabels });
  const row = tablet.find((r) => r.key === "block:a")!;
  assert.equal(row.hidden, true);
  assert.equal(row.locked, true);
  assert.equal(row.label, "Intro");
  assert.equal(buildLayerRows(page, { breakpoint: "base", labels: layerLabels }).find((r) => r.key === "block:a")!.hidden, false);
  const flat = buildLayerRows(flatPage(), { breakpoint: "base", labels: layerLabels });
  assert.deepEqual(flat.map((r) => [r.key, r.depth]), [["block:x", 0], ["block:y", 0], ["block:z", 0]]);
});

test("arrow navigation moves between visible rows and stops at the ends", () => {
  const rows = buildLayerRows(sectionPage(), { breakpoint: "base", labels: layerLabels });
  assert.equal(adjacentLayerKey(rows, "block:a", 1), "block:b");
  assert.equal(adjacentLayerKey(rows, "block:a", -1), "column:c1");
  assert.equal(adjacentLayerKey(rows, "section:s1", -1), "section:s1");
  assert.equal(adjacentLayerKey(rows, "column:c3", 1), "column:c3");
  assert.equal(adjacentLayerKey(rows, null, 1), "section:s1");
  assert.equal(adjacentLayerKey(rows, null, -1), "column:c3");
  assert.equal(adjacentLayerKey([], "x", 1), null);
});

test("slugs validate like the page schema and flag duplicates", () => {
  const pages = [{ id: "1", slug: "home" }, { id: "2", slug: "about" }];
  assert.equal(validatePageSlug("pricing", pages, "1"), null);
  assert.equal(validatePageSlug("home", pages, "1"), null);
  assert.equal(validatePageSlug("about", pages, "1"), "duplicate");
  assert.equal(validatePageSlug("", pages, "1"), "empty");
  assert.equal(validatePageSlug("  ", pages, "1"), "empty");
  assert.equal(validatePageSlug("My Page", pages, "1"), "invalid");
  assert.equal(validatePageSlug("trailing-", pages, "1"), "invalid");
  assert.equal(validatePageSlug("a--b", pages, "1"), "invalid");
  assert.equal(validatePageSlug("a".repeat(121), pages, "1"), "tooLong");
  assert.equal(slugify("  My First Page! "), "my-first-page");
  assert.equal(slugify("---"), "");
});

import { insertionAnchor, parentSelection } from "./page-builder-state";

test("add actions land after the selected block, in the selected column or section, or at the end", () => {
  const page = sectionPage();
  assert.deepEqual(insertionAnchor(page, { pageId: "p1", kind: "block", id: "a" }), {
    sectionId: "s1",
    columnId: "c1",
    index: 1,
  });
  assert.deepEqual(insertionAnchor(page, { pageId: "p1", kind: "column", sectionId: "s1", id: "c2" }), {
    sectionId: "s1",
    columnId: "c2",
  });
  assert.deepEqual(insertionAnchor(page, { pageId: "p1", kind: "section", id: "s2" }), {
    sectionId: "s2",
    columnId: "c3",
  });
  assert.deepEqual(insertionAnchor(page, null), { sectionId: "s2", columnId: "c3" });
  assert.deepEqual(insertionAnchor(flatPage(), { pageId: "p2", kind: "block", id: "x" }), { index: 1 });
  assert.deepEqual(insertionAnchor(flatPage(), null), {});
});

test("the parent of a block is its column, and of a column its section", () => {
  const page = sectionPage();
  assert.deepEqual(parentSelection(page, { pageId: "p1", kind: "block", id: "c" }), {
    pageId: "p1",
    kind: "column",
    sectionId: "s1",
    id: "c2",
  });
  assert.deepEqual(parentSelection(page, { pageId: "p1", kind: "column", sectionId: "s1", id: "c2" }), {
    pageId: "p1",
    kind: "section",
    id: "s1",
  });
  assert.equal(parentSelection(page, { pageId: "p1", kind: "section", id: "s1" }), null);
  assert.equal(parentSelection(flatPage(), { pageId: "p2", kind: "block", id: "x" }), null);
});

import { FLAT_DROP_ID, applyLayerDrop, dropTargetFor } from "./page-builder-state";

test("drop targets resolve blocks to 'before this block' and columns to 'at the end'", () => {
  const page = sectionPage();
  assert.deepEqual(dropTargetFor(page, "b"), { sectionId: "s1", columnId: "c1", index: 1 });
  assert.deepEqual(dropTargetFor(page, "col:c2"), { sectionId: "s1", columnId: "c2" });
  assert.equal(dropTargetFor(page, "col:nope"), null);
  assert.equal(dropTargetFor(page, "missing"), null);
  assert.equal(dropTargetFor(page, FLAT_DROP_ID), null);
  assert.deepEqual(dropTargetFor(flatPage(), FLAT_DROP_ID), {});
  assert.deepEqual(dropTargetFor(flatPage(), "y"), { index: 1 });
});

test("layer drops move blocks across columns and sections and reorder sections", () => {
  const page = sectionPage();
  const beforeC = applyLayerDrop(page, { kind: "block", id: "a" }, { kind: "block", id: "c" });
  assert.deepEqual(ids(beforeC).slice(0, 2), [["b"], ["a", "c"]]);
  const inColumn = applyLayerDrop(page, { kind: "block", id: "a" }, { kind: "column", id: "c2" });
  assert.deepEqual(ids(inColumn).slice(0, 2), [["b"], ["c", "a"]]);
  const inSection = applyLayerDrop(page, { kind: "block", id: "a" }, { kind: "section", id: "s2" });
  assert.deepEqual(ids(inSection), [["b"], ["c"], ["a"]]);
  const down = applyLayerDrop(page, { kind: "block", id: "a" }, { kind: "block", id: "b" });
  assert.deepEqual(ids(down)[0], ["b", "a"]);
  const sections = applyLayerDrop(page, { kind: "section", id: "s1" }, { kind: "section", id: "s2" });
  assert.deepEqual(sections.sections!.map((s) => s.id), ["s2", "s1"]);
  const overBlock = applyLayerDrop(page, { kind: "section", id: "s2" }, { kind: "block", id: "a" });
  assert.deepEqual(overBlock.sections!.map((s) => s.id), ["s2", "s1"]);
  assert.equal(applyLayerDrop(page, { kind: "column", id: "c1" }, { kind: "section", id: "s2" }), page);
  const flat = applyLayerDrop(flatPage(), { kind: "block", id: "x" }, { kind: "block", id: "z" });
  assert.deepEqual(flat.blocks.map((b) => b.id), ["y", "z", "x"]);
});
