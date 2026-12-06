import assert from "node:assert/strict";
import test from "node:test";
import type { EmailTemplateBlock } from "@systemcraft/shared";
import {
  addToCell,
  duplicateBlock,
  findBlock,
  flattenLeaves,
  MAX_CELL_BLOCKS,
  moveBlock,
  moveToNeighbourCell,
  newBlock,
  patchBlock,
  removeBlock,
  setColumnCount,
} from "./email-block-tree";

function fixture() {
  const a = newBlock("text");
  const b = newBlock("heading");
  const c = newBlock("button");
  const columns = newBlock("columns");
  if (columns.type !== "columns") throw new Error("unreachable");
  columns.cells = [[b, a], [c]];
  const tail = newBlock("divider");
  return {
    a,
    b,
    c,
    columns,
    tail,
    blocks: [columns, tail] as EmailTemplateBlock[],
  };
}

test("findBlock locates top-level and nested blocks", () => {
  const { a, c, columns, blocks } = fixture();
  assert.deepEqual(findBlock(blocks, columns.id)?.location, {
    kind: "top",
    index: 0,
  });
  assert.deepEqual(findBlock(blocks, a.id)?.location, {
    kind: "cell",
    parentId: columns.id,
    cell: 0,
    index: 1,
  });
  assert.equal(findBlock(blocks, c.id)?.block, c);
  assert.equal(findBlock(blocks, "missing"), null);
});

test("patch and remove work inside cells without touching other blocks", () => {
  const { a, blocks, tail } = fixture();
  const patched = patchBlock(blocks, a.id, { text: "Hi" });
  assert.equal(
    (findBlock(patched, a.id)?.block as { text: string }).text,
    "Hi",
  );
  assert.equal(patched[1], tail);
  const removed = removeBlock(blocks, a.id);
  assert.equal(findBlock(removed, a.id), null);
  assert.equal(flattenLeaves(removed).length, 3);
});

test("duplicate gives a cell child and a whole columns block fresh ids", () => {
  const { a, columns, blocks } = fixture();
  const inCell = duplicateBlock(blocks, a.id)!;
  assert.notEqual(inCell.id, a.id);
  const parent = inCell.blocks[0];
  assert.equal(parent?.type === "columns" && parent.cells[0]!.length, 3);

  const whole = duplicateBlock(blocks, columns.id)!;
  const copy = whole.blocks[1];
  assert.equal(copy?.type, "columns");
  const originalIds = new Set(flattenLeaves(blocks).map((block) => block.id));
  for (const leaf of flattenLeaves([copy!])) {
    assert.equal(originalIds.has(leaf.id), false);
  }
});

test("a full cell cannot be duplicated into", () => {
  const { columns, blocks } = fixture();
  let current = blocks;
  for (let i = 0; i < MAX_CELL_BLOCKS; i++) {
    current = addToCell(current, columns.id, 1, newBlock("spacer"));
  }
  const cell = (current[0] as typeof columns).cells[1]!;
  assert.equal(cell.length, MAX_CELL_BLOCKS);
  assert.equal(duplicateBlock(current, cell[0]!.id), null);
});

test("move stays inside its own container and clamps at the edges", () => {
  const { a, b, columns, tail, blocks } = fixture();
  const moved = moveBlock(blocks, columns.id, 1);
  assert.equal(moved[0], tail);
  assert.equal(moveBlock(blocks, columns.id, -1), blocks);
  const inCell = moveBlock(blocks, b.id, 1);
  const cell = (inCell[0] as typeof columns).cells[0]!;
  assert.deepEqual(
    cell.map((block) => block.id),
    [a.id, b.id],
  );
  assert.equal(moveBlock(blocks, b.id, -1), blocks);
});

test("moving to a neighbour column appends and respects the bounds", () => {
  const { a, c, blocks } = fixture();
  const right = moveToNeighbourCell(blocks, a.id, 1);
  const parent = right[0] as { cells: { id: string }[][] };
  assert.deepEqual(
    parent.cells[1]!.map((block) => block.id),
    [c.id, a.id],
  );
  // The last column has no right neighbour, so nothing moves.
  const stay = moveToNeighbourCell(blocks, c.id, 1);
  assert.deepEqual(stay, blocks);
});

test("changing the column count never drops content", () => {
  const { columns } = fixture();
  const three = setColumnCount(columns, 3);
  assert.equal(three.cells.length, 3);
  const back = setColumnCount(three, 2);
  assert.equal(back.cells.flat().length, 3);
  const folded = setColumnCount(
    {
      ...columns,
      cells: [
        [columns.cells[0]![0]!],
        [columns.cells[0]![1]!],
        [columns.cells[1]![0]!],
      ],
    },
    2,
  );
  assert.equal(folded.cells.length, 2);
  assert.equal(folded.cells[1]!.length, 2);
});
