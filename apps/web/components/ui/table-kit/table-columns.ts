/**
 * Pure helpers behind `useTableColumns`: no React, no DOM, unit tested.
 * Stored shape: `{"v":1,"ids":["name","email"]}`; `ids` is visible columns in
 * display order.
 */

export type TableColumnCatalogEntry = {
  id: string;
  /** Already translated by the screen. */
  label: string;
  /** Always shown and cannot be unchecked (the primary column). */
  locked?: boolean;
  /** Shown until the user picks their own set. Default: true. */
  defaultVisible?: boolean;
  /** Optional section title in the "Add fields" list. */
  group?: string;
};

export const TABLE_COLUMNS_STORAGE_VERSION = 1;

export function tableColumnsStorageKey(tableId: string): string {
  return `systemcraft:table-columns:v${TABLE_COLUMNS_STORAGE_VERSION}:${tableId}`;
}

/** Default visible ids in catalog order; locked ids are always included. */
export function defaultVisibleIds(
  catalog: readonly TableColumnCatalogEntry[],
): string[] {
  const ids = catalog
    .filter((entry) => entry.locked === true || entry.defaultVisible !== false)
    .map((entry) => entry.id);
  return ids.length > 0 ? ids : catalog.slice(0, 1).map((entry) => entry.id);
}

/**
 * Turns anything (stored value, user input) into a valid ordered id list:
 * non-strings, unknown and duplicate ids are dropped, missing locked ids are
 * forced on at the front, and an unusable result falls back to the defaults.
 */
export function sanitizeVisibleIds(
  raw: unknown,
  catalog: readonly TableColumnCatalogEntry[],
): string[] {
  if (!Array.isArray(raw)) return defaultVisibleIds(catalog);
  const known = new Set(catalog.map((entry) => entry.id));
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string" || !known.has(value) || seen.has(value)) {
      continue;
    }
    seen.add(value);
    ids.push(value);
  }
  const missingLocked = catalog
    .filter((entry) => entry.locked === true && !seen.has(entry.id))
    .map((entry) => entry.id);
  const result = [...missingLocked, ...ids];
  return result.length > 0 ? result : defaultVisibleIds(catalog);
}

/** Parses the stored string; returns null when nothing usable is stored. */
export function parseStoredColumns(
  raw: string | null | undefined,
  catalog: readonly TableColumnCatalogEntry[],
): string[] | null {
  if (typeof raw !== "string" || raw === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { v?: unknown }).v !== TABLE_COLUMNS_STORAGE_VERSION
  ) {
    return null;
  }
  const ids = (parsed as { ids?: unknown }).ids;
  if (!Array.isArray(ids)) return null;
  return sanitizeVisibleIds(ids, catalog);
}

export function serializeVisibleIds(ids: readonly string[]): string {
  return JSON.stringify({ v: TABLE_COLUMNS_STORAGE_VERSION, ids });
}

/** Items that are visible, in the stored display order. */
export function orderByVisibleIds<T extends { id: string }>(
  items: readonly T[],
  visibleIds: readonly string[],
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: T[] = [];
  for (const id of visibleIds) {
    const item = byId.get(id);
    if (item) result.push(item);
  }
  return result;
}
