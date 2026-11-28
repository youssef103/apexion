import assert from "node:assert/strict";
import test from "node:test";
import {
  descendantIds,
  folderPath,
  isDescendant,
  wouldCreateFolderCycle,
} from "./folder-tree.ts";

const folders = [
  { id: "root", parentId: null, name: "Root" },
  { id: "a", parentId: "root", name: "A" },
  { id: "b", parentId: "a", name: "B" },
  { id: "c", parentId: "b", name: "C" },
  { id: "other", parentId: null, name: "Other" },
];

test("folder paths are root-first and stop at the library root", () => {
  assert.deepEqual(
    folderPath(folders, "c").map((f) => f.id),
    ["root", "a", "b", "c"],
  );
  assert.deepEqual(folderPath(folders, null), []);
  assert.deepEqual(folderPath(folders, "missing"), []);
});

test("cycle checks reject self and descendants, allow siblings and ancestors", () => {
  assert.equal(wouldCreateFolderCycle(folders, "a", "a"), true);
  assert.equal(wouldCreateFolderCycle(folders, "a", "b"), true);
  assert.equal(wouldCreateFolderCycle(folders, "a", "c"), true);
  assert.equal(wouldCreateFolderCycle(folders, "a", "root"), false);
  assert.equal(wouldCreateFolderCycle(folders, "a", "other"), false);
  assert.equal(wouldCreateFolderCycle(folders, "a", null), false);
});

test("descendant lookup is safe on a broken parent chain", () => {
  const broken = [...folders, { id: "loop", parentId: "loop", name: "Loop" }];
  assert.equal(isDescendant(broken, "loop", "loop"), true);
  assert.deepEqual([...descendantIds(folders, "a")].sort(), ["a", "b", "c"]);
});
