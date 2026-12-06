import { findBlockLocation, isSectionMode, type BuilderPage } from "../page-builder-blocks";
import { insertionAnchor, type BuilderSelection } from "../page-builder-state";

/**
 * Pure helpers for the Add tab: the remembered state (collapsed groups, recently
 * used items) and the description of where a click will insert.
 */

export type PaletteItemKind = "block" | "section" | "starter";
export type PaletteItemRef = { kind: PaletteItemKind; id: string };

export type PaletteState = {
  collapsed: string[];
  recent: PaletteItemRef[];
};

export const PALETTE_STORAGE_KEY = "systemcraft.sites.palette.v1";
export const MAX_RECENT = 4;

/** Starter blocks are the long tail, so they begin folded. */
export const DEFAULT_PALETTE_STATE: PaletteState = {
  collapsed: ["starter"],
  recent: [],
};

const KINDS: readonly PaletteItemKind[] = ["block", "section", "starter"];

function isRef(value: unknown): value is PaletteItemRef {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate["id"] === "string" &&
    candidate["id"].length > 0 &&
    candidate["id"].length < 64 &&
    typeof candidate["kind"] === "string" &&
    (KINDS as readonly string[]).includes(candidate["kind"])
  );
}

/** Parses stored state. Anything unexpected falls back to the defaults. */
export function parsePaletteState(raw: string | null): PaletteState {
  if (!raw) return DEFAULT_PALETTE_STATE;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_PALETTE_STATE;
    const candidate = value as Record<string, unknown>;
    const collapsed = Array.isArray(candidate["collapsed"])
      ? candidate["collapsed"]
          .filter((entry): entry is string => typeof entry === "string" && entry.length < 32)
          .slice(0, 16)
      : DEFAULT_PALETTE_STATE.collapsed;
    const recent = Array.isArray(candidate["recent"])
      ? candidate["recent"].filter(isRef).slice(0, MAX_RECENT)
      : [];
    return { collapsed, recent };
  } catch {
    return DEFAULT_PALETTE_STATE;
  }
}

export function toggleCollapsed(state: PaletteState, group: string): PaletteState {
  const collapsed = state.collapsed.includes(group)
    ? state.collapsed.filter((entry) => entry !== group)
    : [...state.collapsed, group];
  return { ...state, collapsed };
}

/** Moves (or adds) an item to the front of the recent list. */
export function pushRecent(state: PaletteState, ref: PaletteItemRef): PaletteState {
  const rest = state.recent.filter(
    (entry) => !(entry.kind === ref.kind && entry.id === ref.id),
  );
  return { ...state, recent: [ref, ...rest].slice(0, MAX_RECENT) };
}

/** Drops recents that no longer exist or that the workspace cannot use. */
export function visibleRecent(
  recent: readonly PaletteItemRef[],
  isUsable: (ref: PaletteItemRef) => boolean,
): PaletteItemRef[] {
  return recent.filter(isUsable);
}

export type InsertPlacement =
  | { kind: "afterSection"; sectionName: string; sectionIndex: number }
  | { kind: "endOfPage" }
  | { kind: "inSection"; sectionName: string }
  | { kind: "toPage" };

/**
 * Where a click on a palette item lands. Sections go after the selected section
 * (or at the end), elements go after the selected element or into the selected
 * section's first column, exactly as `insertionAnchor` decides.
 */
export function describePlacement(
  page: BuilderPage | null,
  selection: BuilderSelection | null,
  adds: "section" | "block",
): InsertPlacement {
  if (!page) return { kind: adds === "section" ? "endOfPage" : "toPage" };
  const sections = isSectionMode(page) ? page.sections! : [];
  if (adds === "section") {
    const anchorId = selectedSectionId(page, selection);
    const index = anchorId ? sections.findIndex((section) => section.id === anchorId) : -1;
    const section = index >= 0 ? sections[index] : undefined;
    return section
      ? { kind: "afterSection", sectionName: section.name, sectionIndex: index }
      : { kind: "endOfPage" };
  }
  const target = insertionAnchor(page, selection);
  const section = target.sectionId
    ? sections.find((candidate) => candidate.id === target.sectionId)
    : undefined;
  return section ? { kind: "inSection", sectionName: section.name } : { kind: "toPage" };
}

/** The section a selection sits in, if any. */
export function selectedSectionId(
  page: BuilderPage,
  selection: BuilderSelection | null,
): string | null {
  if (!selection || !isSectionMode(page)) return null;
  if (selection.kind === "section") return selection.id;
  if (selection.kind === "column") return selection.sectionId;
  return findBlockLocation(page, selection.id)?.sectionId ?? null;
}
