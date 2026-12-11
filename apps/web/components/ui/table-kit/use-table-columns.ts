"use client";

/**
 * useTableColumns: "Manage fields" for any table, persisted per user per
 * browser (localStorage `systemcraft:table-columns:v1:<tableId>`).
 *
 * Wire a raw design-system <Table> screen in three steps:
 *
 * 1. Build a static catalog (translated labels) and call the hook:
 *      const cols = useTableColumns("webhooks", [
 *        { id: "name", label: t("name"), locked: true },     // primary: always on
 *        { id: "url", label: t("url") },
 *        { id: "createdAt", label: t("created"), defaultVisible: false },
 *      ]);
 * 2. Gate each header and cell on the same id (hidden columns render nothing):
 *      {cols.isVisible("url") && <TableHead>{t("url")}</TableHead>}
 *      {cols.isVisible("url") && <TableCell>{row.url}</TableCell>}
 *    Empty-state / loading `colSpan` should use `cols.visibleIds.length`.
 * 3. Drop the trigger into the page header or toolbar:
 *      <ManageFieldsButton manager={cols.managerProps} />
 *
 * Order: persisted too, but only used when the hook gets `{ reorderable: true }`
 * (drag handles appear in the drawer). Then render columns from
 * `orderByVisibleIds(catalog, cols.visibleIds)` instead of fixed JSX. Without
 * it, the drawer toggles visibility only and the table keeps its JSX order.
 *
 * SSR: the server and first client render use the defaults; the stored choice
 * is applied right after hydration, so there is no hydration mismatch. Storage
 * failures (private mode, quota) fall back to in-memory state for the session.
 */

import * as React from "react";

import type { ColumnMeta, ColumnsManagerProps } from "./columns-manager";
import {
  defaultVisibleIds,
  parseStoredColumns,
  sanitizeVisibleIds,
  serializeVisibleIds,
  tableColumnsStorageKey,
  type TableColumnCatalogEntry,
} from "./table-columns";

export type UseTableColumnsOptions = {
  /** Show drag handles in the drawer and persist the dragged order. Default: false. */
  reorderable?: boolean;
  /** Translated drawer strings (title, search placeholder, ...). */
  labels?: ColumnsManagerProps["labels"];
};

export type TableColumnsManagerProps = Pick<
  ColumnsManagerProps,
  "open" | "onOpenChange" | "allColumns" | "visibleIds" | "onApply" | "reorderable" | "labels"
>;

export type UseTableColumnsResult = {
  /** Visible column ids in display order. */
  visibleIds: string[];
  isVisible: (id: string) => boolean;
  /** Validates against the catalog, then saves. */
  setVisibleIds: (ids: readonly string[]) => void;
  /** Forget the saved choice and go back to the catalog defaults. */
  reset: () => void;
  /** Spread into <ColumnsManager/>, or pass to <ManageFieldsButton manager=.../>. */
  managerProps: TableColumnsManagerProps;
};

const CHANGE_EVENT = "systemcraft:table-columns-change";
// Session fallback when localStorage throws, so the choice still applies until reload.
const memory = new Map<string, string | null>();

function readRaw(key: string): string | null {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored !== null) return stored;
  } catch {
    // Storage can be blocked or throw; fall through to memory.
  }
  return memory.get(key) ?? null;
}

function writeRaw(key: string, value: string | null) {
  memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Ignored: memory holds the value for this session.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useTableColumns(
  tableId: string,
  columns: readonly TableColumnCatalogEntry[],
  options: UseTableColumnsOptions = {},
): UseTableColumnsResult {
  const { reorderable = false, labels } = options;
  const key = tableColumnsStorageKey(tableId);

  // The server snapshot is null, so hydration renders defaults first.
  const raw = React.useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );

  // Catalogs are usually rebuilt each render, so memoize by content (id, locked, defaultVisible).
  const catalogKey = JSON.stringify(
    columns.map((c) => [c.id, c.locked === true, c.defaultVisible !== false]),
  );
  const catalog = React.useMemo<TableColumnCatalogEntry[]>(
    () =>
      (JSON.parse(catalogKey) as [string, boolean, boolean][]).map(
        ([id, locked, defaultVisible]) =>
          ({ id, locked, defaultVisible }) as TableColumnCatalogEntry,
      ),
    [catalogKey],
  );

  const visibleIds = React.useMemo(
    () => parseStoredColumns(raw, catalog) ?? defaultVisibleIds(catalog),
    [raw, catalog],
  );

  const setVisibleIds = React.useCallback(
    (ids: readonly string[]) => {
      writeRaw(key, serializeVisibleIds(sanitizeVisibleIds(ids, catalog)));
    },
    [key, catalog],
  );

  const reset = React.useCallback(() => writeRaw(key, null), [key]);

  const isVisible = React.useCallback(
    (id: string) => visibleIds.includes(id),
    [visibleIds],
  );

  const [open, setOpen] = React.useState(false);

  const allColumns = React.useMemo<ColumnMeta[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        label: c.label,
        group: c.group,
        locked: c.locked,
      })),
    [columns],
  );

  return {
    visibleIds,
    isVisible,
    setVisibleIds,
    reset,
    managerProps: {
      open,
      onOpenChange: setOpen,
      allColumns,
      visibleIds,
      onApply: setVisibleIds,
      reorderable,
      labels,
    },
  };
}
