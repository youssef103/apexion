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
  useDraggable,
  useDroppable,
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
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarDaysIcon,
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  HandshakeIcon,
  ListIcon,
  MessageCircleIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  RefreshCwIcon,
  Settings2Icon,
  SquareKanbanIcon,
  TagIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Toaster,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  CRM_BULK_JOB_ACTIONS,
  CRM_OPPORTUNITY_STATUSES,
  crmOpportunityStatusSchema,
  type CrmBulkJobAction,
  type CrmOpportunity,
  type CrmOpportunityListResult,
  type CrmOpportunityStatus,
  type CrmStageConfig,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { crmErrorMessage } from "../crm-errors";
import { formatDate } from "../format";
import { formatMoney } from "../opportunity-form";
import { RichTextContent } from "../rich-text/rich-text-editor";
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
} from "../table-kit";
import {
  OPPORTUNITY_CORE_COLUMNS,
  customColumnId,
  opportunityColumnLabel,
  opportunityFieldDescriptors,
  opportunityGroupLabel,
  opportunityStatusLabel,
  toOpportunity,
} from "./opportunity-filters";
import {
  OPPORTUNITIES_EXPORT_MAX_ROWS,
  exportOpportunitiesCsv,
} from "./opportunity-export";
import {
  OpportunitySmartListTabs,
  type OpportunitySaveViewDraft,
} from "./smart-list-tabs";
import {
  toContractFilters,
  toKitFilters,
  useOpportunityView,
} from "./use-opportunity-view";
import { OpportunityModal } from "./opportunity-modal";
import { OpportunityBoardSkeleton } from "./opportunities-skeleton";
import { LoadingRegion } from "@/components/loading/loading-layouts";

const SEARCH_DEBOUNCE_MS = 300;
const SELECT_ALL_LIMIT = 500;
const SELECT_ALL_PAGE_SIZE = 100;

type BoardStage = {
  id: string;
  name: string;
  position: number;
};

type BulkDialog =
  "stage" | "status" | "owner" | "addTag" | "removeTag" | "delete" | null;

const BULK_ACTION_LABELS = (
  t: (key: string) => string,
): Record<CrmBulkJobAction, string> => ({
  update_stage: t("changeStage"),
  update_status: t("changeStatus"),
  update_owner: t("changeOwner"),
  delete: t("deleteOpportunities"),
  add_tag: t("addTag"),
  remove_tag: t("removeTag"),
});

const STATUS_LABELS = (
  t: (key: string) => string,
): Record<CrmOpportunityStatus, string> => ({
  open: opportunityStatusLabel("open", t),
  won: opportunityStatusLabel("won", t),
  lost: opportunityStatusLabel("lost", t),
  abandon: opportunityStatusLabel("abandon", t),
});

/** Status keeps one color per meaning in both the table and the board. */
const STATUS_TONES: Record<CrmOpportunityStatus, string> = {
  open: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  won: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  lost: "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
  abandon:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
};

function bulkActionFor(dialog: BulkDialog): CrmBulkJobAction {
  switch (dialog) {
    case "stage":
      return "update_stage";
    case "status":
      return "update_status";
    case "owner":
      return "update_owner";
    case "addTag":
      return "add_tag";
    case "removeTag":
      return "remove_tag";
    case "delete":
    case null:
      return "delete";
    default: {
      const exhaustive: never = dialog;
      return exhaustive;
    }
  }
}

const DASH = <span className="text-muted-foreground">—</span>;

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <RefreshCwIcon />
        </EmptyMedia>
        <EmptyTitle>{t("couldnTLoadOpportunities")}</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCwIcon data-icon="inline-start" aria-hidden />

        {t("retry")}
      </Button>
    </Empty>
  );
}

/**
 * The GHL-style Opportunities tab: saved views, pipeline selection, a list
 * with bulk actions, and a drag-and-drop board, all backed by the same view
 * state.
 */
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

const COLUMN_WIDTHS: Readonly<Record<string, string>> = {
  title: "w-52",
  companyName: "w-40",
  primaryContactName: "w-40",
  stageName: "w-32",
  status: "w-24",
  amount: "w-32",
  probability: "w-28",
  expectedCloseDate: "w-36",
  primaryEmail: "w-48",
  primaryPhone: "w-32",
  businessName: "w-40",
  source: "w-32",
  lostReason: "w-48",
  notes: "w-56",
  tags: "w-40",
  createdAt: "w-28",
  updatedAt: "w-28",
};

function renderCell(
  opportunity: CrmOpportunity,
  columnId: string,
  tagNames: ReadonlyMap<string, string>,
  currency: string,
  t: (key: string) => string,
) {
  if (columnId === "title") {
    return (
      <span className="block truncate font-medium">{opportunity.title}</span>
    );
  }
  if (columnId === "primaryContactName") {
    const name = opportunity.primaryContactName;
    if (!name) return DASH;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="truncate">{name}</span>
      </span>
    );
  }
  if (columnId === "status") {
    return (
      <Badge
        variant="outline"
        className={cn("px-1.5 py-0 text-xs", STATUS_TONES[opportunity.status])}
      >
        {opportunityStatusLabel(opportunity.status, t)}
      </Badge>
    );
  }
  if (columnId === "amount") {
    return opportunity.amount === undefined || opportunity.amount === null ? (
      DASH
    ) : (
      <span className="block truncate tabular-nums">
        {formatMoney(opportunity.amount, currency)}
      </span>
    );
  }
  if (columnId === "probability") {
    return opportunity.probability === undefined ||
      opportunity.probability === null ? (
      DASH
    ) : (
      <span className="tabular-nums">{opportunity.probability}%</span>
    );
  }
  if (columnId === "tags") {
    if (opportunity.tagIds.length === 0) return DASH;
    return (
      <span className="flex flex-wrap gap-1">
        {opportunity.tagIds.map((id) => (
          <Badge key={id} variant="outline" className="px-1.5 py-0 text-xs">
            {tagNames.get(id) ?? id}
          </Badge>
        ))}
      </span>
    );
  }
  if (columnId === "notes") {
    return opportunity.notes ? (
      <div className="line-clamp-2 text-sm">
        <RichTextContent html={opportunity.notes} />
      </div>
    ) : (
      DASH
    );
  }
  const text = plainCellText(opportunity, columnId, tagNames);
  return text === "" ? DASH : <span className="block truncate">{text}</span>;
}

function plainCellText(
  opportunity: CrmOpportunity,
  columnId: string,
  tagNames: ReadonlyMap<string, string>,
): string {
  switch (columnId) {
    case "companyName":
      return opportunity.companyName;
    case "stageName":
      return opportunity.stageName;
    case "expectedCloseDate":
      return opportunity.expectedCloseDate
        ? formatDate(opportunity.expectedCloseDate)
        : "";
    case "primaryEmail":
      return opportunity.primaryEmail ?? "";
    case "primaryPhone":
      return opportunity.primaryPhone ?? "";
    case "businessName":
      return opportunity.businessName ?? "";
    case "source":
      return opportunity.source ?? "";
    case "lostReason":
      return opportunity.lostReason ?? "";
    case "createdAt":
      return formatDate(opportunity.createdAt);
    case "updatedAt":
      return formatDate(opportunity.updatedAt);
    case "tags":
      return opportunity.tagIds
        .map((id) => tagNames.get(id))
        .filter((name): name is string => name !== undefined)
        .join(", ");
    default:
      return "";
  }
}

function filenameSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "opportunities" : slug;
}

// ---------------------------------------------------------------------------
// Board

type StageUpdateInput = {
  opportunity: CrmOpportunity;
  stage: BoardStage;
  pipelineId: string | null;
};

type QuerySnapshot = [
  readonly unknown[],
  CrmOpportunityListResult | undefined,
][];

/** Cross-column drag with an optimistic cache write and a revert on failure. */
function useOpportunityStageUpdate() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const key = orpc.crm.listOpportunities.key();
  const listQueryKey = orpc.crm.listOpportunities.key({ type: "query" });

  return useMutation({
    mutationFn: async (input: StageUpdateInput) => {
      const opportunity = input.opportunity;
      const [error, updated] = await safe(
        client.crm.updateOpportunity({
          id: opportunity.id,
          title: opportunity.title,
          companyId: opportunity.companyId,
          stageId: input.stage.id,
          status: opportunity.status,
          amount: opportunity.amount ?? null,
          expectedCloseDate: opportunity.expectedCloseDate ?? null,
          primaryContactId: opportunity.primaryContactId ?? null,
          notes: opportunity.notes ?? null,
          conversationId: opportunity.conversationId ?? null,
          pipelineId: input.pipelineId ?? undefined,
          primaryEmail: opportunity.primaryEmail ?? null,
          primaryPhone: opportunity.primaryPhone ?? null,
          businessName: opportunity.businessName ?? null,
          source: opportunity.source ?? null,
          lostReason: opportunity.lostReason ?? null,
          probability: opportunity.probability ?? null,
          tagIds: opportunity.tagIds,
          contactIds: opportunity.contactIds,
          followerIds: opportunity.followerIds,
          customValues: opportunity.customValues,
        }),
      );
      if (!updated)
        throw error ?? new Error(t("couldnTSaveThisOpportunityTryAgain"));
      return updated;
    },
    onMutate: async (input): Promise<QuerySnapshot> => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueriesData<CrmOpportunityListResult>({
        queryKey: listQueryKey,
      });
      queryClient.setQueriesData<CrmOpportunityListResult>(
        { queryKey: listQueryKey },
        (current) =>
          current
            ? {
                ...current,
                opportunities: current.opportunities.map((row) =>
                  row.id === input.opportunity.id
                    ? {
                        ...row,
                        stageId: input.stage.id,
                        stageName: input.stage.name,
                        stagePosition: input.stage.position,
                        pipelineId: input.pipelineId,
                      }
                    : row,
                ),
              }
            : current,
      );
      return previous;
    },
    onError: (_error, _input, previous) => {
      if (previous) {
        for (const [queryKey, data] of previous) {
          queryClient.setQueryData(queryKey, data, { updatedAt: Date.now() });
        }
      }
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

function dropTone(stageName: string): string {
  const name = stageName.toLowerCase();
  if (name.includes("lost")) {
    return "border-rose-500/60 bg-rose-500/10 text-rose-600 dark:text-rose-300";
  }
  if (name.includes("abandon")) {
    return "border-sky-500/60 bg-sky-500/10 text-sky-600 dark:text-sky-300";
  }
  if (name.includes("won") || name.includes("closed")) {
    return "border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300";
  }
  return "border-primary/50 bg-primary/10 text-foreground";
}

function BoardColumn({
  stage,
  opportunities,
  currency,
  collapsed,
  dragging,
  dropTarget,
  width,
  onToggleCollapse,
  onResize,
  onOpen,
  onEdit,
  onCreate,
}: {
  stage: BoardStage;
  opportunities: CrmOpportunity[];
  currency: string;
  collapsed: boolean;
  dragging: boolean;
  dropTarget: boolean;
  width: number;
  onToggleCollapse: () => void;
  onResize: (delta: number) => void;
  onOpen: (opportunity: CrmOpportunity) => void;
  onEdit: (opportunity: CrmOpportunity) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("crm");
  const { isOver, setNodeRef } = useDroppable({ id: stage.id });
  const total = opportunities.reduce(
    (sum, opportunity) => sum + (opportunity.amount ?? 0),
    0,
  );
  const panelId = `stage-panel-${stage.id}`;

  return (
    <section
      ref={setNodeRef}
      aria-label={t("stageTmpl", { name: stage.name })}
      style={{ width: collapsed ? 56 : width }}
      className="relative flex h-full shrink-0 flex-col"
    >
      <div
        className={cn(
          "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-muted/30 ring-1 ring-foreground/10 transition-[box-shadow,background-color] duration-200 motion-reduce:transition-none",
          (isOver || dropTarget) && "bg-primary/5 ring-2 ring-primary/60",
        )}
      >
        <header
          className={cn(
            "relative flex shrink-0 items-center gap-2 border-b border-foreground/5 bg-muted py-2.5",
            collapsed ? "px-3" : "ps-3 pe-8",
          )}
        >
          <div
            className={cn(
              "relative flex min-w-0 flex-1 items-center gap-2",
              collapsed && "justify-center",
            )}
          >
            {collapsed ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-expanded={false}
                aria-controls={panelId}
                aria-label={t("expand", { name: stage.name })}
                onClick={onToggleCollapse}
              >
                <ChevronDownIcon />
              </Button>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-semibold tracking-[-0.01em]">
                    {stage.name}
                  </h3>
                  <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <HandshakeIcon className="size-3.5 shrink-0" aria-hidden />
                    <span className="shrink-0 font-medium text-foreground tabular-nums">
                      {formatMoney(total, currency)}
                    </span>
                    <span aria-hidden className="shrink-0">
                      ·
                    </span>
                    <span className="truncate tabular-nums">
                      {t("opportunit", { total: opportunities.length })}
                    </span>
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-expanded
                  aria-controls={panelId}
                  className="shrink-0 rounded-full"
                  aria-label={t("collapse", { name: stage.name })}
                  onClick={onToggleCollapse}
                >
                  <ChevronDownIcon />
                </Button>
              </>
            )}
          </div>
          {collapsed ? null : (
            <ResizeHandle
              onResize={onResize}
              stageName={stage.name}
              value={width}
              className="absolute end-0 top-1/2 -translate-y-1/2"
            />
          )}
        </header>
        {collapsed ? (
          <div
            id={panelId}
            className="flex min-h-0 flex-1 flex-col items-center pt-2"
          >
            <p className="text-xs text-muted-foreground [writing-mode:vertical-rl]">
              {stage.name} · {opportunities.length}
            </p>
          </div>
        ) : (
          <>
            <div
              id={panelId}
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2"
            >
              {opportunities.length === 0 ? (
                <p
                  className={cn(
                    "flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground transition-colors",
                    dropTarget &&
                      "border-primary/60 bg-primary/10 text-foreground",
                  )}
                >
                  {dropTarget
                    ? t("moveHere", { name: stage.name })
                    : t("dropOpportunitiesHere")}
                </p>
              ) : null}
              {opportunities.map((opportunity) => (
                <OpportunityCard
                  key={opportunity.id}
                  opportunity={opportunity}
                  currency={currency}
                  onOpen={() => onOpen(opportunity)}
                  onEdit={() => onEdit(opportunity)}
                />
              ))}
            </div>
            {dragging ? (
              <div
                className={cn(
                  "flex h-9 shrink-0 items-center justify-center border-t border-dashed text-[11px] font-medium transition-colors",
                  dropTone(stage.name),
                  dropTarget && "opacity-100",
                )}
              >
                {dropTarget ? t("moveHere", { name: stage.name }) : stage.name}
              </div>
            ) : null}
            <footer className="shrink-0 border-t px-3 py-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-center"
                aria-label={t("addOpportunityTo", { name: stage.name })}
                onClick={onCreate}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t("addOpportunity")}
              </Button>
            </footer>
          </>
        )}
      </div>
    </section>
  );
}

function ResizeHandle({
  onResize,
  stageName,
  value,
  className,
}: {
  onResize: (delta: number) => void;
  stageName: string;
  value: number;
  className?: string;
}) {
  const t = useTranslations("crm");
  return (
    <div
      role="separator"
      aria-label={t("resizeColumn", { name: stageName })}
      aria-orientation="vertical"
      aria-valuenow={value}
      aria-valuemin={200}
      aria-valuemax={560}
      tabIndex={0}
      className={cn(
        "group/handle flex h-10 w-6 shrink-0 cursor-col-resize touch-none items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className,
      )}
      onPointerDown={(event) => {
        event.preventDefault();
        const startX = event.clientX;
        const move = (moveEvent: PointerEvent) =>
          onResize(moveEvent.clientX - startX);
        const stop = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", stop);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") onResize(-16);
        if (event.key === "ArrowRight") onResize(16);
      }}
    >
      <span
        aria-hidden
        className="h-5 w-1 rounded-full bg-foreground/15 transition-colors duration-150 group-hover/handle:bg-primary/70 group-focus-visible/handle:bg-primary"
      />
    </div>
  );
}

function OpportunityCard({
  opportunity,
  currency,
  onOpen,
  onEdit,
}: {
  opportunity: CrmOpportunity;
  currency: string;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations("crm");
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: opportunity.id,
    attributes: { role: "group" },
  });
  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t("move", { title: opportunity.title })}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) listeners?.onKeyDown?.(event);
      }}
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const control = event.target.closest(
          "button, a, [role=menuitem], [tabindex]",
        );
        if (control && control !== event.currentTarget) return;
        onOpen();
      }}
      className={cn(
        "group shrink-0 cursor-grab touch-none rounded-lg border border-slate-300 bg-card p-4 text-start transition-colors duration-200 ease-out hover:border-slate-400 focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing motion-reduce:transition-none dark:border-border dark:bg-sidebar dark:hover:border-muted-foreground/45",
        isDragging && "invisible",
      )}
    >
      <OpportunityCardBody
        opportunity={opportunity}
        currency={currency}
        onOpen={onOpen}
        onEdit={onEdit}
      />
    </article>
  );
}

function OpportunityCardBody({
  opportunity,
  currency,
  onOpen,
  onEdit,
}: {
  opportunity: CrmOpportunity;
  currency: string;
  onOpen?: () => void;
  onEdit?: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-medium tracking-[-0.01em]">
            {onOpen ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpen}
                className="block min-h-6 max-w-full cursor-pointer truncate rounded-sm text-start underline-offset-4 transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              >
                {opportunity.title}
              </button>
            ) : (
              <span className="block truncate">{opportunity.title}</span>
            )}
          </h4>
          {opportunity.companyName ? (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {opportunity.companyName}
            </p>
          ) : null}
        </div>
        {onEdit ? (
          <div
            className="-me-1 -mt-1 shrink-0"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <IconButton
                    label={t("actionsForTmpl2", { name: opportunity.title })}
                    variant="ghost"
                    size="icon-sm"
                  />
                }
              >
                <EllipsisVerticalIcon aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={4}>
                <DropdownMenuItem onClick={onEdit}>
                  <PencilIcon aria-hidden />

                  {t("edit")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs">
        <span className="text-muted-foreground">{t("contact4wm8e")}</span>
        <span className="flex min-w-0 items-center gap-1">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
            {(opportunity.primaryContactName ?? "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate">
            {opportunity.primaryContactName ?? t("noPrimaryContact")}
          </span>
        </span>
        <span className="text-muted-foreground">{t("stage10jkt")}</span>
        <span className="truncate">{opportunity.stageName}</span>
        <span className="text-muted-foreground">{t("value1igt8")}</span>
        <span className="font-medium tabular-nums">
          {opportunity.amount === undefined || opportunity.amount === null
            ? "—"
            : formatMoney(opportunity.amount, currency)}
        </span>
        <span className="text-muted-foreground">{t("status1k6dj")}</span>
        <span>
          <Badge
            variant="outline"
            className={cn(
              "px-1.5 py-0 text-xs",
              STATUS_TONES[opportunity.status],
            )}
          >
            {STATUS_LABELS(t)[opportunity.status]}
          </Badge>
        </span>
        <span className="text-muted-foreground">{t("createdOn")}</span>
        <span className="truncate">{formatDate(opportunity.createdAt)}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
        <CardIcon
          label={
            opportunity.primaryPhone
              ? t("call", {
                  name: opportunity.primaryContactName ?? "primary contact",
                  phone: opportunity.primaryPhone,
                })
              : t("noPrimaryPhoneOnFile")
          }
          icon={<PhoneIcon aria-hidden />}
        />
        <CardIcon
          label={
            opportunity.conversationId
              ? t("openTheLinkedConversation")
              : t("noConversationLinked")
          }
          icon={<MessageCircleIcon aria-hidden />}
          badge={opportunity.conversationId ? 1 : undefined}
        />
        <CardIcon
          label={t("tagTmpl", { count: opportunity.tagIds.length })}
          icon={<TagIcon aria-hidden />}
          badge={opportunity.tagIds.length || undefined}
        />
        <CardIcon
          label={t("additionalContactTmpl", {
            count: opportunity.contactIds.length,
          })}
          icon={<UsersIcon aria-hidden />}
          badge={opportunity.contactIds.length || undefined}
        />
        <CardIcon
          label={`Marked ${STATUS_LABELS(t)[opportunity.status].toLowerCase()}`}
          icon={<CheckIcon aria-hidden />}
        />
        <CardIcon
          label={
            opportunity.expectedCloseDate
              ? t("expectedClose", { date: opportunity.expectedCloseDate })
              : t("noExpectedCloseDate")
          }
          icon={<CalendarDaysIcon aria-hidden />}
        />
      </div>
    </>
  );
}

function CardIcon({
  label,
  icon,
  badge,
}: {
  label: string;
  icon: ReactNode;
  badge?: number;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="inline-flex rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5"
          />
        }
      >
        {icon}
        {badge !== undefined && badge > 0 ? (
          <Badge className="-ms-0.5 size-3.5 justify-center px-0 text-[8px] tabular-nums">
            {badge}
          </Badge>
        ) : null}
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// Bulk action dialog

function BulkActionDialog({
  action,
  onOpenChange,
  selectedIds,
  stages,
  tags,
  onQueued,
}: {
  action: BulkDialog;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  stages: readonly BoardStage[];
  tags: readonly { id: string; name: string }[];
  onQueued: () => void;
}) {
  const t = useTranslations("crm");
  const [selectedAction, setSelectedAction] = useState<CrmBulkJobAction>(
    bulkActionFor(action),
  );
  const [stageId, setStageId] = useState("");
  const [status, setStatus] = useState<CrmOpportunityStatus>("open");
  const [ownerId, setOwnerId] = useState("");
  const [tagId, setTagId] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queue = async () => {
    setWorking(true);
    setError(null);
    const [queueError] = await safe(
      client.crm.createBulkJob({
        action: selectedAction,
        targetIds: [...selectedIds],
        payload: {
          ...(selectedAction === "update_stage" && stageId ? { stageId } : {}),
          ...(selectedAction === "update_status" ? { status } : {}),
          ...(selectedAction === "update_owner" && ownerId ? { ownerId } : {}),
          ...((selectedAction === "add_tag" ||
            selectedAction === "remove_tag") &&
          tagId
            ? { tagId }
            : {}),
        },
      }),
    );
    setWorking(false);
    if (queueError) {
      setError(crmErrorMessage(queueError, t("theBulkJobCouldnTBeQueued")));
      return;
    }
    toast.success(t("bulkJobQueued"));
    onQueued();
    onOpenChange(false);
  };

  const needsStage = selectedAction === "update_stage";
  const needsStatus = selectedAction === "update_status";
  const needsOwner = selectedAction === "update_owner";
  const needsTag =
    selectedAction === "add_tag" || selectedAction === "remove_tag";
  const ready =
    selectedIds.length > 0 &&
    (!needsStage || stageId !== "") &&
    (!needsOwner || ownerId.trim() !== "") &&
    (!needsTag || tagId !== "");

  return (
    <Dialog open={action !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{BULK_ACTION_LABELS(t)[selectedAction]}</DialogTitle>
          <DialogDescription>
            This runs in the background for {selectedIds.length} selected
            opportunit{selectedIds.length === 1 ? "y" : "ies"}.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="bulk-action-select">{t("action")}</FieldLabel>
            <Select
              value={selectedAction}
              onValueChange={(value) => {
                if (value) setSelectedAction(value as CrmBulkJobAction);
              }}
            >
              <SelectTrigger id="bulk-action-select" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    value
                      ? BULK_ACTION_LABELS(t)[value as CrmBulkJobAction]
                      : ""
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CRM_BULK_JOB_ACTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {BULK_ACTION_LABELS(t)[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {needsStage ? (
            <Field>
              <FieldLabel htmlFor="bulk-stage">{t("stage")}</FieldLabel>
              <Select
                value={stageId}
                onValueChange={(value) => setStageId(value ?? "")}
              >
                <SelectTrigger id="bulk-stage" className="w-full">
                  <SelectValue placeholder={t("pickAStage")}>
                    {(value: unknown) =>
                      stages.find((stage) => stage.id === value)?.name ?? ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {stages.map((stage) => (
                    <SelectItem key={stage.id} value={stage.id}>
                      {stage.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsStatus ? (
            <Field>
              <FieldLabel htmlFor="bulk-status">{t("status")}</FieldLabel>
              <Select
                value={status}
                onValueChange={(value) => {
                  if (value) setStatus(crmOpportunityStatusSchema.parse(value));
                }}
              >
                <SelectTrigger id="bulk-status" className="w-full">
                  <SelectValue>
                    {(value: unknown) =>
                      value
                        ? STATUS_LABELS(t)[value as CrmOpportunityStatus]
                        : ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {CRM_OPPORTUNITY_STATUSES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {STATUS_LABELS(t)[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsTag ? (
            <Field>
              <FieldLabel htmlFor="bulk-tag">{t("tag")}</FieldLabel>
              <Select
                value={tagId}
                onValueChange={(value) => setTagId(value ?? "")}
              >
                <SelectTrigger id="bulk-tag" className="w-full">
                  <SelectValue placeholder={t("pickATag")}>
                    {(value: unknown) =>
                      tags.find((tag) => tag.id === value)?.name ?? ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {tags.map((tag) => (
                    <SelectItem key={tag.id} value={tag.id}>
                      {tag.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsOwner ? (
            <Field>
              <FieldLabel htmlFor="bulk-owner">{t("ownerId")}</FieldLabel>
              <Input
                id="bulk-owner"
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
                placeholder={t("pasteAMemberId")}
              />
            </Field>
          ) : null}
          {selectedAction === "delete" ? (
            <p className="text-sm text-muted-foreground">
              {t("theOpportunitiesAreDeletedByTheBackgroundJobYouCanFollow")}
            </p>
          ) : null}
          {error !== null && <FieldError>{error}</FieldError>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!ready || working} onClick={() => void queue()}>
            {working ? "Queuing…" : t("queueJob")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
