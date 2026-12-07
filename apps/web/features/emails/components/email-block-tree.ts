import type {
  EmailColumnsBlock,
  EmailLeafBlock,
  EmailLeafBlockType,
  EmailTemplateBlock,
  EmailTemplateBlockType,
} from "@systemcraft/shared";

/**
 * Pure helpers over the block tree (top level + one level of column cells).
 * Everything returns new arrays so callers can feed them straight into the
 * undo history.
 */

export const MAX_TOP_LEVEL_BLOCKS = 60;
export const MAX_CELL_BLOCKS = 10;

export function newBlock(type: EmailLeafBlockType): EmailLeafBlock;
export function newBlock(type: EmailTemplateBlockType): EmailTemplateBlock;
export function newBlock(type: EmailTemplateBlockType): EmailTemplateBlock {
  const id = crypto.randomUUID();
  switch (type) {
    case "heading":
      return { id, type, text: "", level: "h2", align: "left" };
    case "text":
      return { id, type, text: "", align: "left" };
    case "button":
      return { id, type, label: "", url: "", align: "left" };
    case "image":
      return { id, type, url: "", alt: "", width: 100, align: "left" };
    case "quote":
      return { id, type, text: "", author: "", align: "left" };
    case "list":
      return { id, type, items: [""], ordered: false };
    case "divider":
      return { id, type };
    case "spacer":
      return { id, type, height: 24 };
    case "columns":
      return { id, type, cells: [[], []] };
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}

/** Deep copy with fresh ids, so a duplicate never shares ids with the source. */
export function cloneBlock<T extends EmailTemplateBlock>(block: T): T {
  const copy = structuredClone(block);
  copy.id = crypto.randomUUID();
  if (copy.type === "columns") {
    for (const cell of copy.cells) {
      for (const child of cell) child.id = crypto.randomUUID();
    }
  }
  return copy;
}

export function cloneBlocks(blocks: readonly EmailTemplateBlock[]) {
  return blocks.map((block) => cloneBlock(block));
}

export type BlockLocation =
  | { kind: "top"; index: number }
  | { kind: "cell"; parentId: string; cell: number; index: number };

export function findBlock(
  blocks: readonly EmailTemplateBlock[],
  id: string,
): { block: EmailTemplateBlock; location: BlockLocation } | null {
  for (const [index, block] of blocks.entries()) {
    if (block.id === id) return { block, location: { kind: "top", index } };
    if (block.type === "columns") {
      for (const [cell, children] of block.cells.entries()) {
        const at = children.findIndex((child) => child.id === id);
        if (at >= 0) {
          return {
            block: children[at]!,
            location: { kind: "cell", parentId: block.id, cell, index: at },
          };
        }
      }
    }
  }
  return null;
}

/** Apply `patch` to the block with `id`, wherever it lives. */
export function patchBlock(
  blocks: EmailTemplateBlock[],
  id: string,
  patch: Partial<EmailTemplateBlock>,
): EmailTemplateBlock[] {
  return blocks.map((block) => {
    if (block.id === id) return { ...block, ...patch } as EmailTemplateBlock;
    if (block.type === "columns") {
      return {
        ...block,
        cells: block.cells.map((cell) =>
          cell.map((child) =>
            child.id === id
              ? ({ ...child, ...patch } as EmailLeafBlock)
              : child,
          ),
        ),
      };
    }
    return block;
  });
}

export function removeBlock(
  blocks: EmailTemplateBlock[],
  id: string,
): EmailTemplateBlock[] {
  return blocks
    .filter((block) => block.id !== id)
    .map((block) =>
      block.type === "columns"
        ? {
            ...block,
            cells: block.cells.map((cell) =>
              cell.filter((child) => child.id !== id),
            ),
          }
        : block,
    );
}

function updateCells(
  blocks: EmailTemplateBlock[],
  parentId: string,
  fn: (cells: EmailLeafBlock[][]) => EmailLeafBlock[][],
): EmailTemplateBlock[] {
  return blocks.map((block) =>
    block.type === "columns" && block.id === parentId
      ? { ...block, cells: fn(block.cells) }
      : block,
  );
}

/** Insert a duplicate right after the source. Returns the new id. */
export function duplicateBlock(
  blocks: EmailTemplateBlock[],
  id: string,
): { blocks: EmailTemplateBlock[]; id: string } | null {
  const found = findBlock(blocks, id);
  if (!found) return null;
  const { location } = found;
  if (location.kind === "top") {
    if (blocks.length >= MAX_TOP_LEVEL_BLOCKS) return null;
    const copy = cloneBlock(found.block);
    const next = [...blocks];
    next.splice(location.index + 1, 0, copy);
    return { blocks: next, id: copy.id };
  }
  const parent = blocks.find((block) => block.id === location.parentId);
  if (
    parent?.type !== "columns" ||
    (parent.cells[location.cell]?.length ?? 0) >= MAX_CELL_BLOCKS
  ) {
    return null;
  }
  const copy = cloneBlock(found.block) as EmailLeafBlock;
  const next = updateCells(blocks, location.parentId, (cells) =>
    cells.map((cell, cellIndex) => {
      if (cellIndex !== location.cell) return cell;
      const copyCell = [...cell];
      copyCell.splice(location.index + 1, 0, copy);
      return copyCell;
    }),
  );
  return { blocks: next, id: copy.id };
}

/** Move one step up (-1) or down (+1) inside the block's own container. */
export function moveBlock(
  blocks: EmailTemplateBlock[],
  id: string,
  delta: -1 | 1,
): EmailTemplateBlock[] {
  const found = findBlock(blocks, id);
  if (!found) return blocks;
  const { location } = found;
  const swap = <T>(list: T[], index: number) => {
    const to = index + delta;
    const copy = [...list];
    [copy[index], copy[to]] = [copy[to]!, copy[index]!];
    return copy;
  };
  const size =
    location.kind === "top"
      ? blocks.length
      : ((
          blocks.find((block) => block.id === location.parentId) as
            EmailColumnsBlock | undefined
        )?.cells[location.cell]?.length ?? 0);
  const to = location.index + delta;
  // Already at the edge: hand back the same array so callers can skip a commit.
  if (to < 0 || to >= size) return blocks;
  if (location.kind === "top") return swap(blocks, location.index);
  return updateCells(blocks, location.parentId, (cells) =>
    cells.map((cell, cellIndex) =>
      cellIndex === location.cell ? swap(cell, location.index) : cell,
    ),
  );
}

/** Move a cell child into the neighbouring column (-1 or +1), appended at the end. */
export function moveToNeighbourCell(
  blocks: EmailTemplateBlock[],
  id: string,
  delta: -1 | 1,
): EmailTemplateBlock[] {
  const found = findBlock(blocks, id);
  if (!found || found.location.kind !== "cell") return blocks;
  const { parentId, cell, index } = found.location;
  const target = cell + delta;
  return updateCells(blocks, parentId, (cells) => {
    if (target < 0 || target >= cells.length) return cells;
    if (cells[target]!.length >= MAX_CELL_BLOCKS) return cells;
    const child = cells[cell]![index]!;
    return cells.map((list, cellIndex) => {
      if (cellIndex === cell) return list.filter((item) => item.id !== id);
      if (cellIndex === target) return [...list, child];
      return list;
    });
  });
}

export function addToCell(
  blocks: EmailTemplateBlock[],
  parentId: string,
  cell: number,
  block: EmailLeafBlock,
): EmailTemplateBlock[] {
  return updateCells(blocks, parentId, (cells) =>
    cells.map((list, cellIndex) =>
      cellIndex === cell && list.length < MAX_CELL_BLOCKS
        ? [...list, block]
        : list,
    ),
  );
}

/**
 * Change the column count. Shrinking folds the removed cells into the last
 * remaining one (capped) so no content is silently lost, unless it overflows.
 */
export function setColumnCount(
  block: EmailColumnsBlock,
  count: 2 | 3,
): EmailColumnsBlock {
  if (block.cells.length === count) return block;
  if (count > block.cells.length) {
    return { ...block, cells: [...block.cells, []] };
  }
  const kept = block.cells.slice(0, count).map((cell) => [...cell]);
  const overflow = block.cells.slice(count).flat();
  kept[count - 1] = [...kept[count - 1]!, ...overflow].slice(
    0,
    MAX_CELL_BLOCKS,
  );
  return { ...block, cells: kept };
}

/** Blocks nested inside columns, flattened, in reading order. */
export function flattenLeaves(
  blocks: readonly EmailTemplateBlock[],
): EmailLeafBlock[] {
  return blocks.flatMap((block): EmailLeafBlock[] =>
    block.type === "columns" ? block.cells.flat() : [block],
  );
}
