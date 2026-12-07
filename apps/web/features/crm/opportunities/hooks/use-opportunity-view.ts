"use client";

import {
  CRM_PAGE_SIZE_DEFAULT,
  type CrmOpportunitySmartList,
  type CrmOpportunitySmartListView,
  type CrmPipeline,
  type CrmSmartListFilter,
  type CrmSmartListSort,
  type SaveCrmOpportunitySmartListInput,
} from "@systemcraft/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  OPPORTUNITY_DEFAULT_COLUMN_IDS,
  toKitFilters,
  toContractFilters,
} from "@/features/crm/opportunities/lib/opportunity-filters";

export type OpportunityViewSnapshot = {
  filters: CrmSmartListFilter;
  sort: CrmSmartListSort | null;
  columns: readonly string[];
  viewType: CrmOpportunitySmartListView;
  pipelineIds: readonly string[];
};

const ALL_VIEW: OpportunityViewSnapshot = {
  filters: { groups: [] },
  sort: null,
  columns: OPPORTUNITY_DEFAULT_COLUMN_IDS,
  viewType: "board",
  pipelineIds: [],
};

/** The procedure input: page and page size are optional before defaults. */
type OpportunityQueryInput = {
  filters: CrmSmartListFilter;
  search?: string;
  sort?: CrmSmartListSort | null;
  page?: number;
  pageSize?: number;
  pipelineId?: string;
};

/**
 * Builds the list query, only including keys that differ from the handler's
 * defaults so the default view keeps the prefetched query key.
 */
function opportunityListQueryInput(state: {
  search: string;
  filters: CrmSmartListFilter;
  sort: CrmSmartListSort | null;
  page: number;
  pageSize: number;
  pipelineId: string | null;
}): OpportunityQueryInput {
  const input: OpportunityQueryInput = { filters: state.filters };
  const search = state.search.trim();
  if (search !== "") input.search = search;
  if (state.sort) input.sort = state.sort;
  if (state.page !== 1) input.page = state.page;
  if (state.pageSize !== CRM_PAGE_SIZE_DEFAULT) input.pageSize = state.pageSize;
  if (state.pipelineId) input.pipelineId = state.pipelineId;
  return input;
}

export { toKitFilters, toContractFilters };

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
  a: OpportunityViewSnapshot,
  b: OpportunityViewSnapshot,
): boolean {
  if (canonical(a.filters) !== canonical(b.filters)) return false;
  if (canonical(a.sort ?? null) !== canonical(b.sort ?? null)) return false;
  if (a.viewType !== b.viewType) return false;
  if (canonical([...a.pipelineIds]) !== canonical([...b.pipelineIds])) {
    return false;
  }
  if (a.columns.length !== b.columns.length) return false;
  const bSet = new Set(b.columns);
  return a.columns.every((column) => bSet.has(column));
}

function cloneFilters(
  list: CrmOpportunitySmartList | null,
): CrmSmartListFilter {
  if (!list) return { groups: [] };
  return {
    groups: list.filters.groups.map((group) => ({
      op: "and",
      conditions: group.conditions.map((condition) => ({
        ...condition,
        values: [...condition.values],
      })),
    })),
  };
}

/**
 * All state for the Opportunities table and board: search, filters, sort,
 * pagination, visible columns, view type, active pipeline, selection, and the
 * active saved view (`null` is "All").
 */
export function useOpportunityView(
  smartLists: readonly CrmOpportunitySmartList[],
  pipelines: readonly CrmPipeline[],
  initialListId?: string,
) {
  const initialList = initialListId
    ? (smartLists.find((list) => list.id === initialListId) ?? null)
    : null;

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
    ...(initialList?.columns ?? OPPORTUNITY_DEFAULT_COLUMN_IDS),
  ]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(
    initialList?.id ?? null,
  );
  const [viewType, setViewType] = useState<CrmOpportunitySmartListView>(
    initialList?.viewType ?? "board",
  );
  const [activePipelineId, setActivePipelineId] = useState<string | null>(
    initialList?.pipelineIds.length === 1 ? initialList.pipelineIds[0] : null,
  );

  const lastRouteListId = useRef(initialListId ?? null);
  useEffect(() => {
    const routeListId = initialListId ?? null;
    if (routeListId === lastRouteListId.current) return;
    lastRouteListId.current = routeListId;
    const list = initialListId
      ? (smartLists.find((entry) => entry.id === initialListId) ?? null)
      : null;
    setSearch("");
    setFilters(cloneFilters(list));
    setSort(list?.sort ? { ...list.sort } : null);
    setVisibleColumnIds([...(list?.columns ?? OPPORTUNITY_DEFAULT_COLUMN_IDS)]);
    setViewType(list?.viewType ?? "board");
    setActivePipelineId(
      list?.pipelineIds.length === 1 ? list.pipelineIds[0] : null,
    );
    setActiveListId(list?.id ?? null);
    setPage(1);
    setSelectedIds([]);
  }, [initialListId, smartLists]);

  const activeList = useMemo(
    () => smartLists.find((list) => list.id === activeListId) ?? null,
    [smartLists, activeListId],
  );

  const applyList = useCallback((list: CrmOpportunitySmartList | null) => {
    setSearch("");
    setFilters(cloneFilters(list));
    setSort(list?.sort ? { ...list.sort } : null);
    setVisibleColumnIds([...(list?.columns ?? OPPORTUNITY_DEFAULT_COLUMN_IDS)]);
    setViewType(list?.viewType ?? "board");
    setActivePipelineId(
      list?.pipelineIds.length === 1 ? list.pipelineIds[0] : null,
    );
    setActiveListId(list?.id ?? null);
    setPage(1);
    setSelectedIds([]);
  }, []);

  const snapshot: OpportunityViewSnapshot = useMemo(
    () => ({
      filters,
      sort,
      columns: visibleColumnIds,
      viewType,
      pipelineIds: activePipelineId ? [activePipelineId] : [],
    }),
    [filters, sort, visibleColumnIds, viewType, activePipelineId],
  );

  const dirty = useMemo(() => {
    const base: OpportunityViewSnapshot = activeList
      ? {
          filters: activeList.filters,
          sort: activeList.sort,
          columns: activeList.columns,
          viewType: activeList.viewType,
          pipelineIds: activeList.pipelineIds,
        }
      : ALL_VIEW;
    return !snapshotsEqual(snapshot, base);
  }, [activeList, snapshot]);

  const saveInput = useCallback(
    (
      name: string,
      sharing: {
        isDefault: boolean;
        sharedWithAll: boolean;
        shares: { memberId: string; access: "view" | "edit" }[];
      },
    ): SaveCrmOpportunitySmartListInput => ({
      name,
      filters: snapshot.filters,
      sort: snapshot.sort,
      columns: [...snapshot.columns],
      viewType: snapshot.viewType,
      pipelineIds: [...snapshot.pipelineIds],
      isDefault: sharing.isDefault,
      sharedWithAll: sharing.sharedWithAll,
      shares: sharing.shares,
    }),
    [snapshot],
  );

  const activePipeline =
    pipelines.find((pipeline) => pipeline.id === activePipelineId) ?? null;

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
    viewType,
    setViewType,
    activePipelineId,
    setActivePipelineId,
    activePipeline,
    dirty,
    snapshot,
    saveInput,
    queryInput: opportunityListQueryInput({
      search,
      filters,
      sort,
      page,
      pageSize,
      pipelineId: activePipelineId,
    }),
  };
}

export type OpportunityView = ReturnType<typeof useOpportunityView>;
