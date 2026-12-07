"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  DownloadIcon,
  ListIcon,
  PlusIcon,
  Settings2Icon,
  SquareKanbanIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Toaster,
} from "@systemcraft/design-system/components";
import { type CrmOpportunity, type CrmStageConfig } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import {
  BulkBar,
  ColumnsManager,
  CrmTable,
  FilterDrawer,
  SortPopover,
  TablePagination,
  TableToolbar,
  type TableColumn,
  type TableFilterDescriptor,
  type TableFilters,
  type TableSort,
} from "@/components/ui/table-kit";
import {
  OPPORTUNITY_CORE_COLUMNS,
  customColumnId,
  opportunityColumnLabel,
  opportunityFieldDescriptors,
  opportunityGroupLabel,
  toOpportunity,
} from "@/features/crm/opportunities/lib/opportunity-filters";
import {
  OPPORTUNITIES_EXPORT_MAX_ROWS,
  exportOpportunitiesCsv,
} from "@/features/crm/opportunities/lib/opportunity-export";
import {
  OpportunitySmartListTabs,
  type OpportunitySaveViewDraft,
} from "./smart-list-tabs";
import {
  toContractFilters,
  toKitFilters,
  useOpportunityView,
} from "@/features/crm/opportunities/hooks/use-opportunity-view";
import { OpportunityModal } from "./opportunity-modal";
import { OpportunityBoardSkeleton } from "./opportunities-skeleton";
import { LoadingRegion } from "@/components/loading/loading-layouts";
import {
  SEARCH_DEBOUNCE_MS,
  SELECT_ALL_LIMIT,
  SELECT_ALL_PAGE_SIZE,
  BoardStage,
  BulkDialog,
  DASH,
  LoadError,
} from "./opportunity-constants";
import {
  COLUMN_WIDTHS,
  renderCell,
  filenameSlug,
  useOpportunityStageUpdate,
} from "./opportunity-table-cells";
import {
  BoardColumn,
  OpportunityCardBody,
  BulkActionDialog,
} from "./opportunity-board";

export function OpportunitiesTab({
  initialListId,
  initialPipelineId,
}: {
  initialListId?: string;
  initialPipelineId?: string;
}) {
  const t = useTranslations("crm");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: listsData } = useSuspenseQuery(
    orpc.crm.listOpportunitySmartLists.queryOptions(),
  );
  const { data: pipelinesData } = useSuspenseQuery(
    orpc.crm.listPipelines.queryOptions(),
  );
  const { data: settings } = useSuspenseQuery(
    orpc.crm.getSettings.queryOptions(),
  );
  const { data: tagsData } = useSuspenseQuery(orpc.crm.listTags.queryOptions());
  const { data: customFieldsData } = useSuspenseQuery(
    orpc.crm.listCustomFields.queryOptions(),
  );

  const smartLists = listsData.smartLists;
  const pipelines = pipelinesData.pipelines;
  const tags = tagsData.tags;
  const customFields = customFieldsData.customFields;

  const view = useOpportunityView(smartLists, pipelines, initialListId);

  const {
    data,
    isPending,
    isFetching,
    isPlaceholderData,
    isError,
    error,
    refetch,
  } = useQuery({
    ...orpc.crm.listOpportunities.queryOptions({ input: view.queryInput }),
    placeholderData: keepPreviousData,
  });
  const loading = isPending || (isPlaceholderData && isFetching);
  const opportunities = useMemo(
    () => (data?.opportunities ?? []).map(toOpportunity),
    [data],
  );

  const { setActivePipelineId } = view;
  const appliedPipelineId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!initialPipelineId) return;
    if (appliedPipelineId.current === initialPipelineId) return;
    if (!pipelines.some((pipeline) => pipeline.id === initialPipelineId))
      return;
    appliedPipelineId.current = initialPipelineId;
    setActivePipelineId(initialPipelineId);
  }, [initialPipelineId, pipelines, setActivePipelineId]);
  const total = data?.total ?? 0;
  const pageCount = data?.pageCount ?? 1;

  const [searchInput, setSearchInput] = useState(view.search);
  const committedSearch = useRef(view.search);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (view.search !== committedSearch.current) {
      committedSearch.current = view.search;
      setSearchInput(view.search);
    }
  }, [view.search]);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [bulkDialog, setBulkDialog] = useState<BulkDialog>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalOpportunity, setModalOpportunity] = useState<
    CrmOpportunity | undefined
  >();
  const [collapsedStages, setCollapsedStages] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const dragDeltaX = useRef(0);
  const dragPreviewRef = useRef<HTMLElement | null>(null);
  const [overStageId, setOverStageId] = useState<string | null>(null);

  const tagNames = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags],
  );

  const fieldDescriptors = useMemo<TableFilterDescriptor[]>(
    () =>
      opportunityFieldDescriptors({
        pipelines,
        tags,
        customFields,
        translate: t,
      }),
    [pipelines, tags, customFields, t],
  );

  const allColumns = useMemo<TableColumn<CrmOpportunity>[]>(
    () => [
      ...OPPORTUNITY_CORE_COLUMNS.map((meta) => ({
        id: meta.id,
        label: opportunityColumnLabel(meta.id, customFields, t),
        kind: meta.kind,
        group: opportunityGroupLabel(meta.group, t),
        width: COLUMN_WIDTHS[meta.id],
        align: meta.kind === "number" ? ("end" as const) : undefined,
        sortable: meta.id !== "notes" && meta.id !== "tags",
        cell: (opportunity: CrmOpportunity) =>
          renderCell(opportunity, meta.id, tagNames, settings.currency, t),
      })),
      ...customFields.map((field) => ({
        id: customColumnId(field.id),
        label: field.name,
        kind: "text" as const,
        group: t("customFields"),
        width: "w-40",
        cell: (opportunity: CrmOpportunity) => {
          const value = opportunity.customValues.find(
            (entry) => entry.fieldId === field.id,
          )?.value;
          return value ? <span className="block truncate">{value}</span> : DASH;
        },
      })),
    ],
    [customFields, settings.currency, tagNames, t],
  );

  const visibleColumns = useMemo(() => {
    const visible = new Set(view.visibleColumnIds);
    return allColumns.filter((column) => visible.has(column.id));
  }, [allColumns, view.visibleColumnIds]);

  // A GHL board is always one pipeline's stages; "All pipelines" is a list-only
  // view. Use the selected pipeline, or the first one, so cards never vanish.
  const boardPipeline = view.activePipeline ?? pipelines[0] ?? null;

  const boardStages = useMemo<BoardStage[]>(() => {
    if (boardPipeline) {
      return boardPipeline.stages.map((stage: CrmStageConfig) => ({
        id: stage.id,
        name: stage.name,
        position: stage.position,
      }));
    }
    return settings.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
    }));
  }, [boardPipeline, settings.stages]);

  const boardOpportunities = useMemo(
    () =>
      boardPipeline
        ? opportunities.filter(
            (opportunity) => opportunity.pipelineId === boardPipeline.id,
          )
        : opportunities,
    [opportunities, boardPipeline],
  );

  const updateStage = useOpportunityStageUpdate();

  // Prefer the column under the pointer; fall back to the nearest column for
  // keyboard drags, which have no pointer coordinates.
  const boardCollisionDetection: CollisionDetection = (args) => {
    const pointer = pointerWithin(args);
    return pointer.length > 0 ? pointer : closestCenter(args);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragStart({ active }: DragStartEvent) {
    setActiveDragId(String(active.id));
    dragDeltaX.current = 0;
  }

  function handleDragMove({ delta }: DragMoveEvent) {
    dragDeltaX.current = delta.x;
    const angle = Math.max(-8, Math.min(8, delta.x / 10));
    if (dragPreviewRef.current) {
      dragPreviewRef.current.style.transform = `rotate(${angle}deg)`;
    }
  }

  function handleDragOver({ over }: DragOverEvent) {
    setOverStageId(over ? String(over.id) : null);
  }

  function handleDragCancel() {
    setActiveDragId(null);
    dragDeltaX.current = 0;
    setOverStageId(null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveDragId(null);
    dragDeltaX.current = 0;
    setOverStageId(null);
    if (!over) return;
    const opportunity = opportunities.find((entry) => entry.id === active.id);
    if (!opportunity || opportunity.stageId === over.id) return;
    const stage = boardStages.find((entry) => entry.id === over.id);
    if (!stage) return;
    updateStage.mutate({
      opportunity,
      stage,
      pipelineId: view.activePipeline?.id ?? opportunity.pipelineId ?? null,
    });
  }

  const activeDragOpportunity = activeDragId
    ? (opportunities.find((entry) => entry.id === activeDragId) ?? null)
    : null;

  const openCreate = () => {
    setModalOpportunity(undefined);
    setModalOpen(true);
  };

  const openEdit = (opportunity: CrmOpportunity) => {
    setModalOpportunity(opportunity);
    setModalOpen(true);
  };

  const captureDraft = (): OpportunitySaveViewDraft => {
    const conditions = view.filters.groups.reduce(
      (count, group) => count + group.conditions.length,
      0,
    );
    return {
      ...view.snapshot,
      summary: `${t("filtersAppliedCount", { count: conditions })} · ${
        view.viewType === "board" ? t("board") : t("list")
      } · ${t("fieldsSelectedCount", { count: view.visibleColumnIds.length })}`,
    };
  };

  const saveActiveView = async (): Promise<string | null> => {
    const active = view.activeList;
    if (!active) return t("noViewIsSelected");
    const [error] = await safe(
      client.crm.updateOpportunitySmartList({
        id: active.id,
        name: active.name,
        viewType: active.viewType,
        filters: view.filters,
        sort: view.sort,
        columns: [...view.visibleColumnIds],
        pipelineIds: view.activePipelineId ? [view.activePipelineId] : [],
        isDefault: active.isDefault,
        sharedWithAll: active.sharedWithAll,
        shares: active.shares,
      }),
    );
    if (error) {
      return crmErrorMessage(error, t("theViewCouldnTBeSaved"));
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunitySmartLists.key(),
    });
    return null;
  };

  const exportView = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const result = await exportOpportunitiesCsv({
        query: {
          ...view.queryInput,
          page: view.page,
          pageSize: view.pageSize,
        },
        columns: view.visibleColumnIds,
        customFields,
        tags,
        currency: settings.currency,
        translate: t,
        filename: `${view.activeList ? filenameSlug(view.activeList.name) : "opportunities"}.csv`,
      });
      if (result.capped) {
        setNotice(
          t("theExportStoppedAtTheFirstOpportunitiesOfThisView", {
            limit: OPPORTUNITIES_EXPORT_MAX_ROWS,
          }),
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const selectAll = async () => {
    setNotice(null);
    const ids: string[] = [];
    for (
      let page = 1;
      page <= SELECT_ALL_LIMIT / SELECT_ALL_PAGE_SIZE;
      page += 1
    ) {
      const list = await client.crm.listOpportunities({
        ...view.queryInput,
        page,
        pageSize: SELECT_ALL_PAGE_SIZE,
      });
      ids.push(...list.opportunities.map((row) => String(row.id)));
      if (list.total <= page * SELECT_ALL_PAGE_SIZE) break;
    }
    view.setSelectedIds(ids.slice(0, SELECT_ALL_LIMIT));
    if (ids.length >= SELECT_ALL_LIMIT) {
      setNotice(
        t("selectAllIsCappedAtTheFirstOpportunitiesOfThisView", {
          limit: SELECT_ALL_LIMIT,
        }),
      );
    }
  };

  const toolbarActions = [
    {
      label: t("newOpportunity"),
      icon: <PlusIcon data-icon="inline-start" aria-hidden />,
      variant: "default" as const,
      onSelect: openCreate,
    },
    {
      label: t("import"),
      icon: <DownloadIcon aria-hidden />,
      onSelect: () => router.push(routes.crmImports),
    },
  ];

  const menuItems = [
    {
      label: exporting ? t("exporting") : t("exportCsv"),
      icon: <DownloadIcon aria-hidden />,
      disabled: exporting,
      onSelect: () => void exportView(),
    },
    {
      label: t("manageSavedViews"),
      icon: <Settings2Icon aria-hidden />,
      onSelect: () => setManageOpen(true),
    },
  ];

  const bulkActions = [
    {
      label: t("changeStage"),
      onSelect: (ids: string[]) => {
        view.setSelectedIds(ids);
        setBulkDialog("stage");
      },
    },
    {
      label: t("changeStatus"),
      onSelect: (ids: string[]) => {
        view.setSelectedIds(ids);
        setBulkDialog("status");
      },
    },
    {
      label: t("addTag"),
      icon: <TagIcon aria-hidden />,
      onSelect: (ids: string[]) => {
        view.setSelectedIds(ids);
        setBulkDialog("addTag");
      },
    },
    {
      label: t("delete"),
      icon: <Trash2Icon aria-hidden />,
      variant: "destructive" as const,
      onSelect: (ids: string[]) => {
        view.setSelectedIds(ids);
        setBulkDialog("delete");
      },
    },
  ];

  return (
    <section
      aria-label={t("opportunities")}
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      <TableToolbar
        view={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Select
              value={view.activePipelineId ?? "all"}
              onValueChange={(value) => {
                view.setActivePipelineId(value === "all" ? null : value);
                view.setPage(1);
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-44"
                aria-label={t("pipeline")}
              >
                <SelectValue>
                  {(value: unknown) =>
                    value === "all"
                      ? t("allPipelines")
                      : (pipelines.find((entry) => entry.id === value)?.name ??
                        t("allPipelines"))
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allPipelines")}</SelectItem>
                {pipelines.map((pipeline) => (
                  <SelectItem key={pipeline.id} value={pipeline.id}>
                    {pipeline.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <OpportunitySmartListTabs
              activeId={view.activeListId}
              onSelect={view.applyList}
              saveOpen={saveOpen}
              onSaveOpenChange={setSaveOpen}
              manageOpen={manageOpen}
              onManageOpenChange={setManageOpen}
              captureDraft={captureDraft}
              buildSaveInput={view.saveInput}
              onSaveActive={saveActiveView}
              dirty={view.dirty}
            />
            <div
              role="group"
              aria-label={t("viewLayout")}
              className="flex items-center gap-1 rounded-lg border p-0.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("listView")}
                aria-pressed={view.viewType === "list"}
                className="aria-pressed:bg-muted aria-pressed:text-foreground"
                onClick={() => view.setViewType("list")}
              >
                <ListIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("boardView")}
                aria-pressed={view.viewType === "board"}
                className="aria-pressed:bg-muted aria-pressed:text-foreground"
                onClick={() => view.setViewType("board")}
              >
                <SquareKanbanIcon />
              </Button>
            </div>
          </div>
        }
        activeFilterCount={view.filters.groups.reduce(
          (count, group) => count + group.conditions.length,
          0,
        )}
        onOpenFilters={() => setFiltersOpen(true)}
        sortTrigger={
          <SortPopover
            open={sortOpen}
            onOpenChange={setSortOpen}
            sort={view.sort}
            onApply={(sort: TableSort) => {
              view.setSort(sort);
              view.setPage(1);
            }}
            fieldDescriptors={fieldDescriptors}
          />
        }
        countLabel={t("opportunit", { total: total })}
        searchValue={searchInput}
        onSearchChange={(value) => {
          setSearchInput(value);
          if (searchTimer.current) clearTimeout(searchTimer.current);
          searchTimer.current = setTimeout(() => {
            committedSearch.current = value;
            view.setSearch(value);
            view.setPage(1);
          }, SEARCH_DEBOUNCE_MS);
        }}
        searchPlaceholder={t("searchOpportunities")}
        actions={toolbarActions}
        menuItems={menuItems}
        columnsTrigger={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setColumnsOpen(true)}
          >
            <Settings2Icon />

            {t("manageFields")}
          </Button>
        }
      />

      {notice !== null && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {updateStage.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {crmErrorMessage(
            updateStage.error,
            t("couldnTSaveThisOpportunityTryAgain"),
          )}
        </p>
      ) : null}

      {view.viewType === "list" ? (
        <CrmTable
          rows={opportunities}
          columns={visibleColumns}
          getRowId={(opportunity) => opportunity.id}
          selectedIds={view.selectedIds}
          onSelectedIdsChange={view.setSelectedIds}
          sort={view.sort}
          onSortChange={(sort) => {
            view.setSort(sort);
            view.setPage(1);
          }}
          onRowClick={openEdit}
          loading={loading}
          stickyHeader
          error={
            isError ? (
              <LoadError
                message={crmErrorMessage(
                  error,
                  t("somethingWentWrongWhileLoadingThisView"),
                )}
                onRetry={() => void refetch()}
              />
            ) : null
          }
          empty={
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SquareKanbanIcon />
                </EmptyMedia>
                <EmptyTitle>{t("noOpportunitiesYet")}</EmptyTitle>
                <EmptyDescription>
                  {t("addADealOrChangeTheFiltersToSeeOpportunitiesHere")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          }
          footer={
            <TablePagination
              page={view.page}
              pageCount={pageCount}
              onPageChange={view.setPage}
              pageSize={view.pageSize}
              onPageSizeChange={(pageSize) => {
                view.setPageSize(pageSize);
                view.setPage(1);
              }}
            />
          }
        />
      ) : loading ? (
        <LoadingRegion label={t("loading")}>
          <OpportunityBoardSkeleton columns={boardStages.length || undefined} />
        </LoadingRegion>
      ) : isError ? (
        <LoadError
          message={crmErrorMessage(
            error,
            t("somethingWentWrongWhileLoadingThisView"),
          )}
          onRetry={() => void refetch()}
        />
      ) : (
        <DndContext
          id="crm-opportunities-board"
          sensors={sensors}
          collisionDetection={boardCollisionDetection}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragOver={handleDragOver}
          onDragCancel={handleDragCancel}
          onDragEnd={handleDragEnd}
        >
          <div className="-mx-1 mt-3 min-h-136 flex-1 overflow-x-auto px-1 pb-2">
            <div className="flex h-full min-w-max gap-3">
              {boardStages.map((stage) => (
                <BoardColumn
                  key={stage.id}
                  stage={stage}
                  opportunities={boardOpportunities.filter(
                    (opportunity) => opportunity.stageId === stage.id,
                  )}
                  currency={settings.currency}
                  collapsed={collapsedStages.has(stage.id)}
                  dragging={activeDragId !== null}
                  dropTarget={overStageId === stage.id && activeDragId !== null}
                  width={columnWidths[stage.id] ?? 288}
                  onToggleCollapse={() =>
                    setCollapsedStages((current) => {
                      const next = new Set(current);
                      if (next.has(stage.id)) next.delete(stage.id);
                      else next.add(stage.id);
                      return next;
                    })
                  }
                  onResize={(delta) =>
                    setColumnWidths((current) => ({
                      ...current,
                      [stage.id]: Math.min(
                        560,
                        Math.max(200, (current[stage.id] ?? 288) + delta),
                      ),
                    }))
                  }
                  onOpen={openEdit}
                  onEdit={openEdit}
                  onCreate={() => {
                    setModalOpportunity(undefined);
                    setModalOpen(true);
                  }}
                />
              ))}
            </div>
          </div>
          <DragOverlay
            dropAnimation={{
              duration: 180,
              easing: "cubic-bezier(0.2, 0, 0, 1)",
            }}
          >
            {activeDragOpportunity ? (
              <article
                className="rounded-lg border border-slate-300 bg-card p-4 text-start shadow-2xl ring-2 ring-primary/50 dark:border-border dark:bg-sidebar"
                ref={dragPreviewRef}
                style={{
                  width:
                    (columnWidths[activeDragOpportunity.stageId] ?? 288) - 24,
                }}
              >
                <OpportunityCardBody
                  opportunity={activeDragOpportunity}
                  currency={settings.currency}
                />
              </article>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <BulkBar
        selectedIds={view.selectedIds}
        totalCount={total}
        onSelectAll={() => void selectAll()}
        onClearSelection={() => view.setSelectedIds([])}
        actions={bulkActions}
      />

      <FilterDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={toKitFilters(view.filters)}
        onApply={(filters: TableFilters) => {
          view.setFilters(toContractFilters(filters));
          view.setPage(1);
        }}
        fieldDescriptors={fieldDescriptors}
      />
      <ColumnsManager
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        allColumns={allColumns.map((column) => ({
          id: column.id,
          label: column.label,
          group: column.group,
        }))}
        visibleIds={view.visibleColumnIds}
        onApply={view.setVisibleColumnIds}
      />
      <BulkActionDialog
        key={bulkDialog ?? "closed"}
        action={bulkDialog}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        selectedIds={view.selectedIds}
        stages={boardStages}
        tags={tags}
        onQueued={() => {
          view.setSelectedIds([]);
          void queryClient.invalidateQueries({
            queryKey: orpc.crm.listBulkJobs.key(),
          });
        }}
      />
      <OpportunityModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        opportunity={modalOpportunity}
        defaultStageId={boardStages[0]?.id}
        defaultPipelineId={boardPipeline?.id}
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: orpc.crm.listOpportunities.key(),
          });
        }}
      />
      <Toaster position="top-center" />
    </section>
  );
}
