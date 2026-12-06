import type { StyleBreakpoint } from "@systemcraft/shared";
import {
  blocksToSections,
  cloneBlockWithNewId,
  findBlockLocation,
  isSectionMode,
  moveBlockInSections,
  type BlockType,
  type BuilderBlock,
  type BuilderPage,
  type BuilderSection,
} from "./page-builder-blocks";
import { blockLayerName, isBlockLocked } from "./page-builder-content";
import { isHiddenAt, type StyleSettingsRecord } from "./page-builder-style";

/**
 * Pure page-state operations behind the page builder: selection, insertion,
 * movement, clipboard, layers and breadcrumbs. Nothing here touches React, so
 * every helper is covered by unit tests.
 */

const createId = () => crypto.randomUUID();

export type BuilderSelection =
  | { pageId: string; kind: "block"; id: string }
  | { pageId: string; kind: "section"; id: string }
  | { pageId: string; kind: "column"; sectionId: string; id: string };

/** Where inserted blocks go. Without section ids the page uses its flat list. */
export type InsertTarget =
  | { sectionId: string; columnId: string; index?: number }
  | { sectionId?: undefined; columnId?: undefined; index?: number };

export function arrayMove<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length) return next;
  const clamped = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  next.splice(clamped, 0, item!);
  return next;
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

/** Converts a flat-list page to section mode; pages already in it are returned as is. */
export function ensureSections(
  page: BuilderPage,
  sectionName: string,
  id: () => string = createId,
): BuilderPage {
  if (isSectionMode(page)) return page;
  return { ...page, sections: blocksToSections(page.blocks, sectionName, id) };
}

export function createSection(
  name: string,
  columnCount = 1,
  id: () => string = createId,
): BuilderSection {
  return {
    id: id(),
    name,
    settings: {},
    columns: Array.from({ length: Math.max(1, Math.min(4, columnCount)) }, () => ({
      id: id(),
      blocks: [],
    })),
  };
}

export function reidBlock(block: BuilderBlock, id: () => string = createId): BuilderBlock {
  return cloneBlockWithNewId(block, id);
}

/** A deep copy of a section with fresh ids for the section, columns and blocks. */
export function reidSection(
  section: BuilderSection,
  id: () => string = createId,
): BuilderSection {
  return {
    id: id(),
    name: section.name,
    settings: { ...section.settings },
    columns: section.columns.map((column) => ({
      id: id(),
      blocks: column.blocks.map((block) => reidBlock(block, id)),
    })),
  };
}

/** Inserts sections at `index` (default: the end); the page becomes section mode. */
export function insertSectionsAt(
  page: BuilderPage,
  sections: readonly BuilderSection[],
  index: number | undefined,
  fallbackName: string,
  id: () => string = createId,
): BuilderPage {
  const base = ensureSections(page, fallbackName, id);
  const list = [...base.sections!];
  const at = index === undefined ? list.length : Math.max(0, Math.min(list.length, index));
  list.splice(at, 0, ...sections);
  return { ...base, sections: list };
}

export function moveSectionTo(
  page: BuilderPage,
  sectionId: string,
  toIndex: number,
): BuilderPage {
  if (!isSectionMode(page)) return page;
  const from = page.sections!.findIndex((section) => section.id === sectionId);
  if (from < 0) return page;
  const to = Math.max(0, Math.min(page.sections!.length - 1, toIndex));
  if (from === to) return page;
  return { ...page, sections: arrayMove(page.sections!, from, to) };
}

export function moveSectionBy(page: BuilderPage, sectionId: string, delta: number): BuilderPage {
  if (!isSectionMode(page)) return page;
  const from = page.sections!.findIndex((section) => section.id === sectionId);
  return from < 0 ? page : moveSectionTo(page, sectionId, from + delta);
}

export function updateSection(
  page: BuilderPage,
  sectionId: string,
  update: (section: BuilderSection) => BuilderSection,
): BuilderPage {
  if (!isSectionMode(page)) return page;
  let changed = false;
  const sections = page.sections!.map((section) => {
    if (section.id !== sectionId) return section;
    const next = update(section);
    if (next !== section) changed = true;
    return next;
  });
  return changed ? { ...page, sections } : page;
}

/** Applies a patch to a settings record; undefined or empty values remove the key. */
export function patchSettings(
  settings: StyleSettingsRecord,
  patch: Record<string, string | undefined>,
): StyleSettingsRecord {
  const next = { ...settings };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === "") delete next[key];
    else next[key] = value;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

export type ColumnSlot = {
  sectionId: string;
  columnId: string;
  sectionIndex: number;
  columnIndex: number;
  blocks: BuilderBlock[];
};

/** Every column in reading order. */
export function columnSlots(page: BuilderPage): ColumnSlot[] {
  if (!isSectionMode(page)) return [];
  return page.sections!.flatMap((section, sectionIndex) =>
    section.columns.map((column, columnIndex) => ({
      sectionId: section.id,
      columnId: column.id,
      sectionIndex,
      columnIndex,
      blocks: column.blocks,
    })),
  );
}

/** Inserts blocks at the target; an unknown column falls back to the first one. */
export function insertBlocksInPage(
  page: BuilderPage,
  blocks: readonly BuilderBlock[],
  target: InsertTarget = {},
): BuilderPage {
  if (blocks.length === 0) return page;
  if (!isSectionMode(page)) {
    const list = [...page.blocks];
    const at = target.index === undefined ? list.length : clampIndex(target.index, list.length);
    list.splice(at, 0, ...blocks);
    return { ...page, blocks: list };
  }
  const slots = columnSlots(page);
  const slot =
    slots.find((candidate) => candidate.columnId === target.columnId) ?? slots[0];
  if (!slot) return page;
  return {
    ...page,
    sections: page.sections!.map((section) =>
      section.id !== slot.sectionId
        ? section
        : {
            ...section,
            columns: section.columns.map((column) => {
              if (column.id !== slot.columnId) return column;
              const list = [...column.blocks];
              const at =
                target.index === undefined ? list.length : clampIndex(target.index, list.length);
              list.splice(at, 0, ...blocks);
              return { ...column, blocks: list };
            }),
          },
    ),
  };
}

function clampIndex(index: number, length: number): number {
  return Math.max(0, Math.min(length, index));
}

/**
 * Moves a block to a column (section mode) or a position in the flat list.
 * `index` is the block's final position; it defaults to the end.
 */
export function moveBlockInPage(
  page: BuilderPage,
  blockId: string,
  target: InsertTarget,
): BuilderPage {
  if (!isSectionMode(page)) {
    const from = page.blocks.findIndex((block) => block.id === blockId);
    if (from < 0) return page;
    const to = target.index === undefined ? page.blocks.length - 1 : target.index;
    return from === Math.max(0, Math.min(page.blocks.length - 1, to))
      ? page
      : { ...page, blocks: arrayMove(page.blocks, from, to) };
  }
  if (!target.sectionId || !target.columnId) return page;
  const sections = moveBlockInSections(page.sections!, blockId, {
    sectionId: target.sectionId,
    columnId: target.columnId,
    index: target.index,
  });
  return sections === page.sections ? page : { ...page, sections };
}

/**
 * Moves a block one step up or down. At the top or bottom of a column it
 * crosses into the neighbouring column (or section) instead of stopping.
 */
export function moveBlockBy(page: BuilderPage, blockId: string, delta: -1 | 1): BuilderPage {
  const location = findBlockLocation(page, blockId);
  if (!location) return page;
  const target = location.index + delta;
  if (target >= 0 && target < location.blocks.length) {
    return moveBlockInPage(
      page,
      blockId,
      location.sectionId
        ? { sectionId: location.sectionId, columnId: location.columnId!, index: target }
        : { index: target },
    );
  }
  if (!location.sectionId) return page;
  const slots = columnSlots(page);
  const at = slots.findIndex((slot) => slot.columnId === location.columnId);
  const next = slots[at + delta];
  if (!next) return page;
  return moveBlockInPage(page, blockId, {
    sectionId: next.sectionId,
    columnId: next.columnId,
    index: delta < 0 ? next.blocks.length : 0,
  });
}

/** Where `blockId` sits, or null when it is not on the page. */
export function findBlockParents(
  page: BuilderPage,
  blockId: string,
): { section: BuilderSection; sectionIndex: number; columnIndex: number } | null {
  if (!isSectionMode(page)) return null;
  for (const [sectionIndex, section] of page.sections!.entries()) {
    for (const [columnIndex, column] of section.columns.entries()) {
      if (column.blocks.some((block) => block.id === blockId)) {
        return { section, sectionIndex, columnIndex };
      }
    }
  }
  return null;
}

export function getBlock(page: BuilderPage, blockId: string): BuilderBlock | null {
  const location = findBlockLocation(page, blockId);
  return location ? (location.blocks[location.index] ?? null) : null;
}

/** True when the selection still points at something on the page. */
export function selectionExists(page: BuilderPage, selection: BuilderSelection | null): boolean {
  if (!selection || selection.pageId !== page.id) return false;
  if (selection.kind === "block") return findBlockLocation(page, selection.id) !== null;
  if (!isSectionMode(page)) return false;
  const section = page.sections!.find((candidate) => candidate.id === (selection.kind === "section" ? selection.id : selection.sectionId));
  if (!section) return false;
  return selection.kind === "section" || section.columns.some((column) => column.id === selection.id);
}

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

export type ClipboardPayload =
  | { kind: "blocks"; blocks: BuilderBlock[] }
  | { kind: "section"; section: BuilderSection };

export type PasteAnchor =
  | { kind: "block"; blockId: string }
  | { kind: "column"; sectionId: string; columnId: string }
  | { kind: "section"; sectionId: string };

export function copyBlock(page: BuilderPage, blockId: string): ClipboardPayload | null {
  const block = getBlock(page, blockId);
  return block ? { kind: "blocks", blocks: [{ ...block, settings: { ...block.settings } }] } : null;
}

export function copySection(page: BuilderPage, sectionId: string): ClipboardPayload | null {
  const section = page.sections?.find((candidate) => candidate.id === sectionId);
  if (!section) return null;
  return {
    kind: "section",
    section: {
      ...section,
      settings: { ...section.settings },
      columns: section.columns.map((column) => ({
        ...column,
        blocks: column.blocks.map((block) => ({ ...block, settings: { ...block.settings } })),
      })),
    },
  };
}

export type PasteResult = {
  page: BuilderPage;
  selected: { kind: "block" | "section"; id: string } | null;
};

/**
 * Pastes a clipboard payload with fresh ids. Blocks land after the anchor
 * block, at the end of the anchor column, or in the first column of the anchor
 * section; sections land after the anchor's section. Without an anchor they go
 * to the end of the page.
 */
export function pasteClipboard(
  page: BuilderPage,
  payload: ClipboardPayload,
  anchor: PasteAnchor | null,
  sectionName: string,
  id: () => string = createId,
): PasteResult {
  if (payload.kind === "section") {
    const base = ensureSections(page, sectionName, id);
    const sectionId =
      anchor?.kind === "section"
        ? anchor.sectionId
        : anchor?.kind === "column"
          ? anchor.sectionId
          : anchor?.kind === "block"
            ? findBlockParents(base, anchor.blockId)?.section.id
            : undefined;
    const index = sectionId
      ? base.sections!.findIndex((section) => section.id === sectionId) + 1
      : undefined;
    const copy = reidSection(payload.section, id);
    return {
      page: insertSectionsAt(base, [copy], index || undefined, sectionName, id),
      selected: { kind: "section", id: copy.id },
    };
  }
  const blocks = payload.blocks.map((block) => reidBlock(block, id));
  if (blocks.length === 0) return { page, selected: null };
  let target: InsertTarget = {};
  if (isSectionMode(page)) {
    const slots = columnSlots(page);
    if (anchor?.kind === "block") {
      const location = findBlockLocation(page, anchor.blockId);
      if (location?.sectionId) {
        target = {
          sectionId: location.sectionId,
          columnId: location.columnId!,
          index: location.index + 1,
        };
      }
    } else if (anchor?.kind === "column") {
      target = { sectionId: anchor.sectionId, columnId: anchor.columnId };
    } else if (anchor?.kind === "section") {
      const slot = slots.find((candidate) => candidate.sectionId === anchor.sectionId);
      if (slot) target = { sectionId: slot.sectionId, columnId: slot.columnId };
    } else {
      const last = slots[slots.length - 1];
      if (last) target = { sectionId: last.sectionId, columnId: last.columnId };
    }
  } else if (anchor?.kind === "block") {
    const location = findBlockLocation(page, anchor.blockId);
    if (location) target = { index: location.index + 1 };
  }
  return {
    page: insertBlocksInPage(page, blocks, target),
    selected: { kind: "block", id: blocks[blocks.length - 1]!.id },
  };
}

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------

export type Crumb = {
  kind: "page" | "section" | "column" | "block";
  id: string;
  sectionId?: string;
  label: string;
};

export function breadcrumbPath(
  page: BuilderPage,
  selection: BuilderSelection | null,
  labels: { column: (number: number) => string; block: (block: BuilderBlock) => string },
): Crumb[] {
  const path: Crumb[] = [{ kind: "page", id: page.id, label: page.name }];
  if (!selection || selection.pageId !== page.id) return path;
  if (selection.kind === "block") {
    const location = findBlockLocation(page, selection.id);
    if (!location) return path;
    const block = location.blocks[location.index]!;
    if (location.sectionId) {
      const section = page.sections!.find((candidate) => candidate.id === location.sectionId)!;
      const columnIndex = section.columns.findIndex((column) => column.id === location.columnId);
      path.push(
        { kind: "section", id: section.id, label: section.name },
        {
          kind: "column",
          id: location.columnId!,
          sectionId: section.id,
          label: labels.column(columnIndex + 1),
        },
      );
    }
    path.push({
      kind: "block",
      id: block.id,
      sectionId: location.sectionId ?? undefined,
      label: labels.block(block),
    });
    return path;
  }
  const sectionId = selection.kind === "section" ? selection.id : selection.sectionId;
  const section = page.sections?.find((candidate) => candidate.id === sectionId);
  if (!section) return path;
  path.push({ kind: "section", id: section.id, label: section.name });
  if (selection.kind === "column") {
    const columnIndex = section.columns.findIndex((column) => column.id === selection.id);
    if (columnIndex >= 0) {
      path.push({
        kind: "column",
        id: selection.id,
        sectionId: section.id,
        label: labels.column(columnIndex + 1),
      });
    }
  }
  return path;
}

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

export type LayerRow = {
  /** Unique, stable key: `section:<id>`, `column:<id>` or `block:<id>`. */
  key: string;
  kind: "section" | "column" | "block";
  id: string;
  sectionId: string | null;
  columnId: string | null;
  depth: number;
  label: string;
  blockType?: BlockType;
  hidden: boolean;
  locked: boolean;
  /** Section and column rows can collapse their children. */
  expandable: boolean;
  childCount: number;
  /** Position among siblings, for keyboard hints and boundary checks. */
  index: number;
  siblingCount: number;
};

export type LayerOptions = {
  query?: string;
  collapsed?: ReadonlySet<string>;
  breakpoint: StyleBreakpoint;
  labels: { column: (number: number) => string; block: (type: BlockType) => string };
};

export const layerKey = (kind: LayerRow["kind"], id: string) => `${kind}:${id}`;

/** The visible layer rows, in document order, after search and collapsing. */
export function buildLayerRows(page: BuilderPage, options: LayerOptions): LayerRow[] {
  const query = (options.query ?? "").trim().toLowerCase();
  const collapsed = options.collapsed ?? new Set<string>();
  const blockMatches = (block: BuilderBlock) =>
    !query ||
    blockLayerName(block, options.labels.block(block.type)).toLowerCase().includes(query) ||
    block.content.toLowerCase().includes(query);

  const blockRow = (
    block: BuilderBlock,
    depth: number,
    sectionId: string | null,
    columnId: string | null,
    index: number,
    siblingCount: number,
  ): LayerRow => ({
    key: layerKey("block", block.id),
    kind: "block",
    id: block.id,
    sectionId,
    columnId,
    depth,
    label: blockLayerName(block, options.labels.block(block.type)),
    blockType: block.type,
    hidden: isHiddenAt(block.settings, options.breakpoint, block.type === "spacer" ? "spacer" : "block"),
    locked: isBlockLocked(block),
    expandable: false,
    childCount: 0,
    index,
    siblingCount,
  });

  if (!isSectionMode(page)) {
    return page.blocks
      .filter(blockMatches)
      .map((block, index, list) => blockRow(block, 0, null, null, index, list.length));
  }

  const rows: LayerRow[] = [];
  const sections = page.sections!;
  sections.forEach((section, sectionIndex) => {
    const sectionMatch = !query || section.name.toLowerCase().includes(query);
    const columnRows: LayerRow[][] = section.columns.map((column, columnIndex) => {
      const columnLabel = options.labels.column(columnIndex + 1);
      const columnMatch = !query || columnLabel.toLowerCase().includes(query);
      const everything = sectionMatch || columnMatch;
      const blocks = everything ? column.blocks : column.blocks.filter(blockMatches);
      if (!everything && blocks.length === 0) return [];
      const list: LayerRow[] = [
        {
          key: layerKey("column", column.id),
          kind: "column",
          id: column.id,
          sectionId: section.id,
          columnId: column.id,
          depth: 1,
          label: columnLabel,
          hidden: false,
          locked: false,
          expandable: column.blocks.length > 0,
          childCount: column.blocks.length,
          index: columnIndex,
          siblingCount: section.columns.length,
        },
      ];
      if (!query && collapsed.has(layerKey("column", column.id))) return list;
      blocks.forEach((block, index) =>
        list.push(blockRow(block, 2, section.id, column.id, index, blocks.length)),
      );
      return list;
    });
    const anyChild = columnRows.some((list) => list.length > 0);
    if (query && !sectionMatch && !anyChild) return;
    rows.push({
      key: layerKey("section", section.id),
      kind: "section",
      id: section.id,
      sectionId: section.id,
      columnId: null,
      depth: 0,
      label: section.name,
      hidden: isHiddenAt(section.settings, options.breakpoint, "section"),
      locked: false,
      expandable: true,
      childCount: section.columns.length,
      index: sectionIndex,
      siblingCount: sections.length,
    });
    if (!query && collapsed.has(layerKey("section", section.id))) return;
    for (const list of columnRows) rows.push(...list);
  });
  return rows;
}

/** The row `delta` steps from `key`; stays put at the ends. */
export function adjacentLayerKey(
  rows: readonly LayerRow[],
  key: string | null,
  delta: 1 | -1,
): string | null {
  if (rows.length === 0) return null;
  const at = key ? rows.findIndex((row) => row.key === key) : -1;
  if (at < 0) return rows[delta > 0 ? 0 : rows.length - 1]!.key;
  return rows[Math.max(0, Math.min(rows.length - 1, at + delta))]!.key;
}

// ---------------------------------------------------------------------------
// Page fields
// ---------------------------------------------------------------------------

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type SlugProblem = "empty" | "invalid" | "tooLong" | "duplicate";

/** Mirrors the page schema's slug rule, plus uniqueness among sibling pages. */
export function validatePageSlug(
  slug: string,
  pages: readonly { id: string; slug: string }[],
  pageId: string,
): SlugProblem | null {
  const value = slug.trim();
  if (!value) return "empty";
  if (value.length > 120) return "tooLong";
  if (!SLUG_PATTERN.test(value)) return "invalid";
  if (pages.some((page) => page.id !== pageId && page.slug === value)) return "duplicate";
  return null;
}

/** Best-effort conversion of free text to a valid slug. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

// ---------------------------------------------------------------------------
// Where "add" actions land
// ---------------------------------------------------------------------------

/**
 * The default place new blocks go for the current selection: after the
 * selected block, at the end of the selected column, in the first column of the
 * selected section, or at the end of the page.
 */
export function insertionAnchor(
  page: BuilderPage,
  selection: BuilderSelection | null,
): InsertTarget {
  if (!isSectionMode(page)) {
    if (selection?.kind === "block") {
      const location = findBlockLocation(page, selection.id);
      if (location) return { index: location.index + 1 };
    }
    return {};
  }
  const slots = columnSlots(page);
  if (selection?.kind === "block") {
    const location = findBlockLocation(page, selection.id);
    if (location?.sectionId) {
      return {
        sectionId: location.sectionId,
        columnId: location.columnId!,
        index: location.index + 1,
      };
    }
  }
  if (selection?.kind === "column") {
    return { sectionId: selection.sectionId, columnId: selection.id };
  }
  if (selection?.kind === "section") {
    const slot = slots.find((candidate) => candidate.sectionId === selection.id);
    if (slot) return { sectionId: slot.sectionId, columnId: slot.columnId };
  }
  const last = slots[slots.length - 1];
  return last ? { sectionId: last.sectionId, columnId: last.columnId } : {};
}

/** The selection a breadcrumb or "select parent" action points to. */
export function parentSelection(
  page: BuilderPage,
  selection: BuilderSelection | null,
): BuilderSelection | null {
  if (!selection) return null;
  if (selection.kind === "block") {
    const location = findBlockLocation(page, selection.id);
    if (!location?.sectionId) return null;
    return { pageId: page.id, kind: "column", sectionId: location.sectionId, id: location.columnId! };
  }
  if (selection.kind === "column") {
    return { pageId: page.id, kind: "section", id: selection.sectionId };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Drag and drop targets
// ---------------------------------------------------------------------------

/** The droppable id of an empty column area, or of the flat list, on the canvas. */
export function columnDropId(columnId: string): string {
  return `col:${columnId}`;
}
export const FLAT_DROP_ID = "col:flat";

/**
 * Resolves the droppable under the pointer to an insert target: over a block
 * means "before that block", over a column area means "at its end".
 */
export function dropTargetFor(page: BuilderPage, overId: string): InsertTarget | null {
  if (overId === FLAT_DROP_ID) return isSectionMode(page) ? null : {};
  if (overId.startsWith("col:")) {
    const columnId = overId.slice("col:".length);
    const slot = columnSlots(page).find((candidate) => candidate.columnId === columnId);
    return slot ? { sectionId: slot.sectionId, columnId } : null;
  }
  const location = findBlockLocation(page, overId);
  if (!location) return null;
  return location.sectionId
    ? { sectionId: location.sectionId, columnId: location.columnId!, index: location.index }
    : { index: location.index };
}

export type LayerKind = "section" | "column" | "block";

/**
 * Applies a drop in the Layers panel. Blocks can land before another block, at
 * the end of a column, or in a section's first column; sections reorder to the
 * position of the section under them. Anything else leaves the page unchanged.
 */
export function applyLayerDrop(
  page: BuilderPage,
  active: { kind: LayerKind; id: string },
  over: { kind: LayerKind; id: string },
): BuilderPage {
  if (active.kind === "block") {
    if (over.kind === "block") {
      const target = dropTargetFor(page, over.id);
      return target ? moveBlockInPage(page, active.id, target) : page;
    }
    if (over.kind === "column") {
      const target = dropTargetFor(page, columnDropId(over.id));
      return target ? moveBlockInPage(page, active.id, target) : page;
    }
    const slot = columnSlots(page).find((candidate) => candidate.sectionId === over.id);
    return slot
      ? moveBlockInPage(page, active.id, { sectionId: slot.sectionId, columnId: slot.columnId })
      : page;
  }
  if (active.kind === "section" && isSectionMode(page)) {
    const sectionId =
      over.kind === "section"
        ? over.id
        : over.kind === "column"
          ? columnSlots(page).find((slot) => slot.columnId === over.id)?.sectionId
          : findBlockParents(page, over.id)?.section.id;
    const to = page.sections!.findIndex((section) => section.id === sectionId);
    return to < 0 ? page : moveSectionTo(page, active.id, to);
  }
  return page;
}
