import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesStatusFilter,
  pageAfterRemoval,
  paginate,
  pruneSelection,
  runBulk,
  selectionState,
  setVisibleSelection,
  siteRowStatus,
  toggleSelection,
  totalPagesFor,
} from "./sites-area-logic";

const draft = { status: "draft", version: 1, publishedVersion: null } as const;
const live = { status: "published", version: 3, publishedVersion: 3 } as const;
const changed = {
  status: "published",
  version: 5,
  publishedVersion: 3,
} as const;

test("siteRowStatus separates draft, published and unpublished changes", () => {
  assert.equal(siteRowStatus(draft), "draft");
  assert.equal(siteRowStatus(live), "published");
  assert.equal(siteRowStatus(changed), "changed");
  assert.equal(
    siteRowStatus({ status: "published", version: 2, publishedVersion: null }),
    "draft",
  );
});

test("status filter treats changed as published", () => {
  assert.equal(matchesStatusFilter(changed, "published"), true);
  assert.equal(matchesStatusFilter(changed, "draft"), false);
  assert.equal(matchesStatusFilter(draft, "draft"), true);
  assert.equal(matchesStatusFilter(draft, "all"), true);
});

test("pagination clamps and removal lands on a valid page", () => {
  assert.equal(totalPagesFor(0, 15), 1);
  assert.equal(totalPagesFor(31, 15), 3);
  const items = Array.from({ length: 31 }, (_, index) => index);
  assert.deepEqual(paginate(items, 3, 15).items, [30]);
  assert.equal(paginate(items, 9, 15).page, 3);
  assert.equal(paginate([], 4, 15).page, 1);
  // 16 rows on 2 pages, remove the lone row of page 2.
  assert.equal(pageAfterRemoval(2, 16, 1, 15), 1);
  assert.equal(pageAfterRemoval(2, 40, 3, 15), 2);
  assert.equal(pageAfterRemoval(1, 3, 3, 15), 1);
});

test("selection helpers do not mutate their input", () => {
  const start = new Set(["a"]);
  const next = toggleSelection(start, "b");
  assert.deepEqual([...start], ["a"]);
  assert.deepEqual([...next].sort(), ["a", "b"]);
  assert.deepEqual([...toggleSelection(next, "a")], ["b"]);

  const ids = ["a", "b", "c"];
  assert.equal(selectionState(ids, new Set()), "none");
  assert.equal(selectionState(ids, new Set(["a"])), "some");
  assert.equal(selectionState(ids, new Set(ids)), "all");
  assert.equal(selectionState([], new Set(["x"])), "none");

  const all = setVisibleSelection(new Set(["z"]), ids, true);
  assert.deepEqual([...all].sort(), ["a", "b", "c", "z"]);
  assert.deepEqual([...setVisibleSelection(all, ids, false)], ["z"]);
});

test("pruneSelection keeps identity when nothing is dropped", () => {
  const selected = new Set(["a", "b"]);
  assert.equal(pruneSelection(selected, ["a", "b", "c"]), selected);
  assert.deepEqual([...pruneSelection(selected, ["b"])], ["b"]);
});

test("runBulk collects failures and bounds concurrency", async () => {
  let running = 0;
  let peak = 0;
  const result = await runBulk(
    ["1", "2", "3", "4", "5", "6"],
    async (id) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (id === "3") throw new Error("nope");
    },
    2,
  );
  assert.equal(peak <= 2, true);
  assert.deepEqual(result.succeeded.sort(), ["1", "2", "4", "5", "6"]);
  assert.deepEqual(result.failed, [{ id: "3", message: "nope" }]);
  assert.deepEqual(await runBulk([], async () => {}), {
    succeeded: [],
    failed: [],
  });
});
