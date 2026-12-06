"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Input } from "@systemcraft/design-system/components";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ColumnsIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  LockIcon,
  PanelTopIcon,
  SearchIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  adjacentLayerKey,
  applyLayerDrop,
  buildLayerRows,
  type LayerRow,
} from "../page-builder-state";
import { deviceBreakpoint } from "../page-builder-style";
import { BLOCK_ICONS, useBlockLabel } from "./block-meta";
import { useBuilderActions, useBuilderView } from "./contexts";

function RenameInput({
  initial,
  onDone,
  label,
}: {
  initial: string;
  onDone: (name: string | null) => void;
  label: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Input
      autoFocus
      aria-label={label}
      className="h-6 min-w-0 flex-1 px-1.5 text-xs"
      value={value}
      maxLength={120}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") onDone(value);
        else if (event.key === "Escape") onDone(null);
      }}
      onBlur={() => onDone(value)}
    />
  );
}

function LayerItem({
  row,
  selected,
  focusable,
  collapsed,
  renaming,
  onToggleCollapse,
  onStartRename,
  onFinishRename,
}: {
  row: LayerRow;
  selected: boolean;
  focusable: boolean;
  collapsed: boolean;
  renaming: boolean;
  onToggleCollapse: (key: string) => void;
  onStartRename: (key: string) => void;
  onFinishRename: (row: LayerRow, name: string | null) => void;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const blockLabel = useBlockLabel();
  const { device } = useBuilderView();
  const draggable = row.kind !== "column" && !row.locked;
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.key, disabled: { draggable: !draggable } });
  const Icon =
    row.kind === "section" ? PanelTopIcon : row.kind === "column" ? ColumnsIcon : BLOCK_ICONS[row.blockType!];

  const select = () => {
    if (row.kind === "section") actions.selectSection(row.id);
    else if (row.kind === "column") actions.selectColumn(row.sectionId!, row.id);
    else actions.selectBlock(row.id);
  };

  return (
    <div
      ref={setNodeRef}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-selected={selected}
      aria-expanded={row.expandable ? !collapsed : undefined}
      data-layer-key={row.key}
      tabIndex={focusable ? 0 : -1}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        transition,
        paddingInlineStart: `${row.depth * 14 + 4}px`,
      }}
      onClick={select}
      onDoubleClick={() => row.kind !== "column" && onStartRename(row.key)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        } else if (event.key === "F2" && row.kind !== "column") {
          event.preventDefault();
          onStartRename(row.key);
        }
      }}
      className={cn(
        "group/layer relative flex h-7 cursor-pointer items-center gap-1 rounded-md pe-1 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
        selected && "bg-muted font-medium",
        isDragging && "z-10 opacity-60",
        row.hidden && "text-muted-foreground",
      )}
    >
      {row.expandable ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={collapsed ? t("builder.layersPanel.expand") : t("builder.layersPanel.collapse")}
          onClick={(event) => {
            event.stopPropagation();
            onToggleCollapse(row.key);
          }}
          className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:text-foreground"
        >
          {collapsed ? (
            <ChevronRightIcon className="size-3.5 rtl:rotate-180" />
          ) : (
            <ChevronDownIcon className="size-3.5" />
          )}
        </button>
      ) : (
        <span className="size-5 shrink-0" aria-hidden />
      )}
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {renaming ? (
        <RenameInput
          initial={row.kind === "block" && row.label === blockLabel(row.blockType!) ? "" : row.label}
          label={t("builder.layersPanel.layerName")}
          onDone={(name) => onFinishRename(row, name)}
        />
      ) : (
        <span className="min-w-0 flex-1 truncate">{row.label}</span>
      )}
      {!renaming ? (
        <span className="flex shrink-0 items-center">
          {row.kind !== "column" ? (
            <button
              type="button"
              aria-label={t(row.hidden ? "builder.responsive.showHere" : "builder.responsive.hideHere", {
                device: t(`editor.device.${device}`),
              })}
              onClick={(event) => {
                event.stopPropagation();
                actions.toggleVisibility(row.kind as "section" | "block", row.id);
              }}
              className={cn(
                "grid size-5 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                !row.hidden && "opacity-0 group-focus-within/layer:opacity-100 group-hover/layer:opacity-100",
              )}
            >
              {row.hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            </button>
          ) : null}
          {row.kind === "block" ? (
            <button
              type="button"
              aria-label={t("builder.layersPanel.lock")}
              aria-pressed={row.locked}
              onClick={(event) => {
                event.stopPropagation();
                actions.toggleLock(row.id);
              }}
              className={cn(
                "grid size-5 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                !row.locked && "opacity-0 group-focus-within/layer:opacity-100 group-hover/layer:opacity-100",
              )}
            >
              <LockIcon className="size-3.5" />
            </button>
          ) : null}
          {draggable ? (
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              {...listeners}
              tabIndex={-1}
              aria-label={t("builder.layersPanel.drag", { name: row.label })}
              onClick={(event) => event.stopPropagation()}
              className="grid size-5 cursor-grab touch-none place-items-center rounded text-muted-foreground opacity-0 outline-none group-focus-within/layer:opacity-100 group-hover/layer:opacity-100 active:cursor-grabbing"
            >
              <GripVerticalIcon className="size-3.5" />
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** The Layers tab: a searchable tree with rename, hide, lock, drag and keyboard navigation. */
export function LayersPanel() {
  const t = useTranslations("sites");
  const blockLabel = useBlockLabel();
  const actions = useBuilderActions();
  const { active, selection, device } = useBuilderView();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const breakpoint = deviceBreakpoint(device);

  const rows = useMemo(
    () =>
      active
        ? buildLayerRows(active, {
            query,
            collapsed,
            breakpoint,
            labels: {
              column: (number) => t("builder.columnNumber", { number }),
              block: blockLabel,
            },
          })
        : [],
    [active, query, collapsed, breakpoint, t, blockLabel],
  );
  const selectedKey = selection
    ? `${selection.kind}:${selection.id}`
    : null;
  const focusKey = rows.some((row) => row.key === selectedKey) ? selectedKey : (rows[0]?.key ?? null);
  const itemIds = useMemo(() => rows.map((row) => row.key), [rows]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const split = (key: string) => {
    const index = key.indexOf(":");
    return { kind: key.slice(0, index) as LayerRow["kind"], id: key.slice(index + 1) };
  };

  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    if (!over || dragged.id === over.id) return;
    const from = split(String(dragged.id));
    const to = split(String(over.id));
    actions.updatePage((page) => applyLayerDrop(page, from, to));
  };

  const focusRow = (key: string) => {
    treeRef.current?.querySelector<HTMLElement>(`[data-layer-key="${CSS.escape(key)}"]`)?.focus();
  };

  const selectRow = (row: LayerRow) => {
    if (row.kind === "section") actions.selectSection(row.id);
    else if (row.kind === "column") actions.selectColumn(row.sectionId!, row.id);
    else actions.selectBlock(row.id);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const current = (event.target as HTMLElement).closest<HTMLElement>("[data-layer-key]")?.dataset.layerKey ?? focusKey;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = adjacentLayerKey(rows, current, event.key === "ArrowDown" ? 1 : -1);
      const row = rows.find((candidate) => candidate.key === next);
      if (next && row) {
        selectRow(row);
        focusRow(next);
      }
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const row = rows.find((candidate) => candidate.key === current);
      if (!row?.expandable) return;
      const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
      const expand = (event.key === "ArrowRight") !== rtl;
      if (expand === collapsed.has(row.key)) {
        event.preventDefault();
        toggleCollapse(row.key);
      }
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const row = event.key === "Home" ? rows[0] : rows[rows.length - 1];
      if (row) {
        selectRow(row);
        focusRow(row.key);
      }
    }
  };

  const toggleCollapse = (key: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const finishRename = (row: LayerRow, name: string | null) => {
    setRenaming(null);
    if (name !== null && row.kind !== "column") actions.renameLayer(row.kind, row.id, name);
    focusRow(row.key);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
      <div className="relative">
        <SearchIcon
          className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={t("builder.searchLayers")}
          placeholder={t("builder.searchLayers")}
          className="h-8 ps-8 text-xs"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <DndContext id="page-builder-layers-dnd" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
          <div
            ref={treeRef}
            role="tree"
            aria-label={t("builder.layers")}
            aria-multiselectable={false}
            onKeyDown={onKeyDown}
            className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto"
          >
            {rows.map((row) => (
              <LayerItem
                key={row.key}
                row={row}
                selected={row.key === selectedKey}
                focusable={row.key === focusKey}
                collapsed={collapsed.has(row.key)}
                renaming={renaming === row.key}
                onToggleCollapse={toggleCollapse}
                onStartRename={setRenaming}
                onFinishRename={finishRename}
              />
            ))}
            {rows.length === 0 ? (
              <p className="px-1 py-2 text-xs text-muted-foreground">
                {query ? t("builder.palette.noMatches") : t("builder.layersPanel.empty")}
              </p>
            ) : null}
          </div>
        </SortableContext>
      </DndContext>
      <p className="text-[11px] text-muted-foreground">{t("builder.layersPanel.hint")}</p>
    </div>
  );
}
