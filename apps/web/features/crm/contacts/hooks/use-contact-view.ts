"use client";

import {
  CRM_PAGE_SIZE_DEFAULT,
  type CrmSmartList,
  type CrmSmartListFilter,
  type CrmSmartListSort,
  type SaveCrmSmartListInput,
} from "@systemcraft/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TableFilters } from "@/components/ui/table-kit";

/** The columns a fresh contacts table shows before any smart list is applied. */
const CONTACT_DEFAULT_COLUMN_IDS = [
  "name",
  "phone",
  "email",
  "companyName",
  "createdAt",
] as const;

/** What a smart list captures: its filters, sort, and visible columns. */
type ContactViewSnapshot = {
  filters: CrmSmartListFilter;
  sort: CrmSmartListSort | null;
  columns: readonly string[];
};

const ALL_VIEW: ContactViewSnapshot = {
  filters: { groups: [] },
  sort: null,
  columns: CONTACT_DEFAULT_COLUMN_IDS,
};

/** The contacts-table query's optional keys, shaped like the contract input. */
type ContactListQueryInput = {
  filters: CrmSmartListFilter;
  search?: string;
  sort?: CrmSmartListSort;
  page?: number;
  pageSize?: number;
};

/**
 * Builds the `listContacts` input from the view state. Keys are only added
 * when they differ from the handler's defaults, so the default view's query
 * key stays exactly the prefetched `{ filters: { groups: [] } }` key.
 */
function contactListQueryInput(state: {
  search: string;
  filters: CrmSmartListFilter;
  sort: CrmSmartListSort | null;
  page: number;
  pageSize: number;
}): ContactListQueryInput {
  const input: ContactListQueryInput = { filters: state.filters };
  const search = state.search.trim();
  if (search !== "") input.search = search;
  if (state.sort) input.sort = state.sort;
  if (state.page !== 1) input.page = state.page;
  if (state.pageSize !== CRM_PAGE_SIZE_DEFAULT) input.pageSize = state.pageSize;
  return input;
}

/**
 * The kit's filter drawer speaks `TableFilters` (no group `op`); the contract
 * wants the constant `"and"`. These convert between the two shapes.
 */
export function toKitFilters(filters: CrmSmartListFilter): TableFilters {
  return {
    groups: filters.groups.map((group) => ({
      conditions: group.conditions.map((condition) => ({
        ...condition,
        values: [...condition.values],
      })),
    })),
  };
}

export function toContractFilters(filters: TableFilters): CrmSmartListFilter {
  return {
    groups: filters.groups.map((group) => ({
      op: "and",
      conditions: group.conditions.map((condition) => ({
        ...condition,
        values: [...condition.values],
      })),
    })),
  };
}

/** A stable serialization: object keys sorted, arrays sorted too. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry) => {
    if (entry === null || typeof entry !== "object") return entry;
    const normalized = Array.isArray(entry)
      ? entry.map((item) => JSON.parse(canonical(item)))
      : Object.fromEntries(
          Object.entries(entry).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        );
    return Array.isArray(normalized) ? normalized.sort() : normalized;
  });
}

function snapshotsEqual(
  a: ContactViewSnapshot,
  b: ContactViewSnapshot,
): boolean {
  if (canonical(a.filters) !== canonical(b.filters)) return false;
  if (canonical(a.sort ?? null) !== canonical(b.sort ?? null)) return false;
  if (a.columns.length !== b.columns.length) return false;
  const bSet = new Set(b.columns);
  return a.columns.every((column) => bSet.has(column));
}

/**
 * The contacts table's view state, shared by the contacts tab and the smart
 * lists: search, the filter AST, sort, pagination, visible columns, row
 * selection, and which smart list is active ("all" is `null`). Mutations
 * reset the page; applying a smart list or the all view resets the whole
 * view and the selection.
 */
export function useContactView(
  smartLists: readonly CrmSmartList[],
  initialListId?: string,
) {
  const initialList = initialListId
    ? (smartLists.find((list) => list.id === initialListId) ?? null)
    : null;
  const cloneFilters = (list: CrmSmartList | null): CrmSmartListFilter =>
    list
      ? {
          groups: list.filters.groups.map((group) => ({
            op: "and",
            conditions: group.conditions.map((condition) => ({
              ...condition,
              values: [...condition.values],
            })),
          })),
        }
      : { groups: [] };

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<CrmSmartListFilter>(() =>
    cloneFilters(initialList),
  );
  const [sort, setSort] = useState<CrmSmartListSort | null>(
    initialList?.sort ? { ...initialList.sort } : null,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(CRM_PAGE_SIZE_DEFAULT);
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[]>([
    ...(initialList?.columns ?? CONTACT_DEFAULT_COLUMN_IDS),
  ]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(
    initialList?.id ?? null,
  );

  const lastRouteListId = useRef(initialListId ?? null);
  useEffect(() => {
    if (initialListId === lastRouteListId.current) return;
    lastRouteListId.current = initialListId ?? null;
    const list = initialListId
      ? (smartLists.find((entry) => entry.id === initialListId) ?? null)
      : null;
    setSearch("");
    setFilters(cloneFilters(list));
    setSort(list?.sort ? { ...list.sort } : null);
    setVisibleColumnIds([...(list?.columns ?? CONTACT_DEFAULT_COLUMN_IDS)]);
    setActiveListId(list?.id ?? null);
    setPage(1);
    setSelectedIds([]);
  }, [initialListId, smartLists]);

  const activeList = useMemo(
    () => smartLists.find((list) => list.id === activeListId) ?? null,
    [smartLists, activeListId],
  );

  const applyList = useCallback((list: CrmSmartList | null) => {
    setSearch("");
    setFilters(
      list
        ? {
            groups: list.filters.groups.map((group) => ({
              op: "and",
              conditions: group.conditions.map((condition) => ({
                ...condition,
                values: [...condition.values],
              })),
            })),
          }
        : { groups: [] },
    );
    setSort(list ? (list.sort ? { ...list.sort } : null) : null);
    setVisibleColumnIds(
      list
        ? list.columns.map((column) => column)
        : [...CONTACT_DEFAULT_COLUMN_IDS],
    );
    setActiveListId(list?.id ?? null);
    setPage(1);
    setSelectedIds([]);
  }, []);

  const snapshot: ContactViewSnapshot = useMemo(
    () => ({ filters, sort, columns: visibleColumnIds }),
    [filters, sort, visibleColumnIds],
  );

  /** True when the current filters/sort/columns differ from the active view. */
  const dirty = useMemo(() => {
    const base: ContactViewSnapshot = activeList
      ? {
          filters: activeList.filters,
          sort: activeList.sort,
          columns: activeList.columns,
        }
      : ALL_VIEW;
    return !snapshotsEqual(snapshot, base);
  }, [activeList, snapshot]);

  /** The smart-list save payload for the current view. */
  const saveInput = useCallback(
    (name: string): SaveCrmSmartListInput => ({
      name,
      filters: snapshot.filters,
      sort: snapshot.sort,
      columns: [...snapshot.columns],
    }),
    [snapshot],
  );

  return {
    search,
    setSearch,
    filters,
    setFilters,
    sort,
    setSort,
    page,
    setPage,
    pageSize,
    setPageSize,
    visibleColumnIds,
    setVisibleColumnIds,
    selectedIds,
    setSelectedIds,
    activeListId,
    activeList,
    applyList,
    dirty,
    saveInput,
    queryInput: contactListQueryInput({
      search,
      filters,
      sort,
      page,
      pageSize,
    }),
  };
}
