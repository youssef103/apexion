"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/ui/sheet";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ChevronRightIcon,
  GripVerticalIcon,
  LockIcon,
} from "lucide-react";

export type ColumnMeta = {
  id: string;
  label: string;
  /** Section title in "Add fields". Ungrouped hidden fields list flat. */
  group?: string;
  /** Always shown: checked, disabled, and not draggable. */
  locked?: boolean;
};

/** Every string the drawer shows; omitted ones fall back to the crm/common translations. */
export type ColumnsManagerLabels = {
  title: string;
  description: string;
  searchPlaceholder: string;
  fieldsInTable: string;
  addFields: string;
  noMatches: string;
  cancel: string;
  apply: string;
  count: (visible: number, total: number) => string;
  reorder: (field: string) => string;
  alwaysShown: (field: string) => string;
};

export type ColumnsManagerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Every column the table supports; the order Apply reports visibility unless `reorderable`. */
  allColumns: readonly ColumnMeta[];
  /** Visible ids; their order is the display order when `reorderable`. */
  visibleIds: readonly string[];
  /** Receives visible ids: catalog order, or the dragged order when `reorderable`. */
  onApply: (visibleIds: string[]) => void;
  /** Adds drag handles to "Fields in table" so the user can set the column order. */
  reorderable?: boolean;
  labels?: Partial<ColumnsManagerLabels>;
  /** Optional slot, e.g. an "add custom field" link. */
  addCustomField?: React.ReactNode;
};

/**
 * Column manager as a right-side sheet: toggles for the columns already in the
 * table, plus collapsible "add fields" groups for the hidden ones. One draft
 * list drives both sections, so removing and re-adding a column keeps its place
 * (unless reorderable, where a re-added column goes last).
 */
export function ColumnsManager({
  open,
  onOpenChange,
  allColumns,
  visibleIds,
  onApply,
  reorderable = false,
  labels,
  addCustomField,
}: ColumnsManagerProps) {
  const t = useTranslations("crm");
  const tc = useTranslations("common");
  const text: ColumnsManagerLabels = {
    title: labels?.title ?? t("columns"),
    description: labels?.description ?? t("chooseWhichFieldsTheTableShows"),
    searchPlaceholder: labels?.searchPlaceholder ?? t("searchFields"),
    fieldsInTable: labels?.fieldsInTable ?? t("fieldsInTable"),
    addFields: labels?.addFields ?? t("addFields"),
    noMatches: labels?.noMatches ?? t("noFieldsMatchYourSearch"),
    cancel: labels?.cancel ?? t("cancel"),
    apply: labels?.apply ?? t("apply"),
    count:
      labels?.count ??
      ((visible, total) => t("fieldsCount", { count: visible, total })),
    reorder: labels?.reorder ?? ((field) => tc("reorderField", { field })),
    alwaysShown:
      labels?.alwaysShown ?? ((field) => tc("fieldAlwaysShown", { field })),
  };

  const [draft, setDraft] = React.useState<readonly string[]>([]);
  const [search, setSearch] = React.useState("");
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(
    new Set(),
  );
  const wasOpen = React.useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  React.useEffect(() => {
    if (open && !wasOpen.current) {
      const known = new Set(allColumns.map((column) => column.id));
      setDraft(visibleIds.filter((id) => known.has(id)));
      setSearch("");
      setCollapsed(new Set());
    }
    wasOpen.current = open;
  }, [open, visibleIds, allColumns]);

  const draftSet = new Set(draft);
  const byId = new Map(allColumns.map((column) => [column.id, column]));
  const query = search.trim().toLowerCase();
  const matches = (column: ColumnMeta) =>
    !query ||
    column.label.toLowerCase().includes(query) ||
    (column.group ?? "").toLowerCase().includes(query);

  const inTable: ColumnMeta[] = reorderable
    ? draft.flatMap((id) => {
        const column = byId.get(id);
        return column ? [column] : [];
      })
    : allColumns.filter((column) => draftSet.has(column.id));
  const visibleColumns = inTable.filter(matches);
  // Dragging a filtered subset would be ambiguous, so reordering waits for an empty search.
  const canDrag = reorderable && query === "";

  const hiddenGroups: Array<[string, ColumnMeta[]]> = [];
  for (const column of allColumns) {
    if (draftSet.has(column.id) || !matches(column)) continue;
    const group = column.group ?? "";
    const existing = hiddenGroups.find(([name]) => name === group);
    if (existing) {
      existing[1].push(column);
    } else {
      hiddenGroups.push([group, [column]]);
    }
  }

  const toggle = (id: string, checked: boolean) => {
    setDraft((current) => {
      if (checked) return current.includes(id) ? current : [...current, id];
      return current.filter((value) => value !== id);
    });
  };

  const toggleCollapsed = (group: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((current) => {
      const from = current.indexOf(String(active.id));
      const to = current.indexOf(String(over.id));
      if (from < 0 || to < 0) return current;
      return arrayMove([...current], from, to);
    });
  };

  const apply = () => {
    onApply(
      reorderable
        ? inTable.map((column) => column.id)
        : allColumns
            .filter((column) => draftSet.has(column.id))
            .map((column) => column.id),
    );
    onOpenChange(false);
  };

  const renderRow = (column: ColumnMeta) =>
    canDrag ? (
      <SortableColumnRow
        key={column.id}
        column={column}
        reorderLabel={text.reorder(column.label)}
        lockedLabel={text.alwaysShown(column.label)}
        onToggle={(checked) => toggle(column.id, checked)}
      />
    ) : (
      <ColumnToggleRow
        key={column.id}
        id={`columns-in-table-${column.id}`}
        label={column.label}
        checked
        locked={column.locked}
        lockedLabel={text.alwaysShown(column.label)}
        onToggle={(checked) => toggle(column.id, checked)}
      />
    );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>{text.title}</SheetTitle>
          <SheetDescription>{text.description}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={text.searchPlaceholder}
            aria-label={text.searchPlaceholder}
            className="text-sm"
          />
          <section className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted-foreground">
              {text.fieldsInTable}
            </p>
            {visibleColumns.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted-foreground">
                {text.noMatches}
              </p>
            ) : canDrag ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
              >
                <SortableContext
                  items={visibleColumns.map((column) => column.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {visibleColumns.map(renderRow)}
                </SortableContext>
              </DndContext>
            ) : (
              visibleColumns.map(renderRow)
            )}
          </section>
          {hiddenGroups.length > 0 && (
            <section className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">
                {text.addFields}
              </p>
              {hiddenGroups.map(([group, fields]) => {
                const isCollapsed = group !== "" && collapsed.has(group);
                return (
                  <div key={group}>
                    {group !== "" && (
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        className="flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-start text-sm font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                        onClick={() => toggleCollapsed(group)}
                      >
                        <ChevronRightIcon
                          className={cn(
                            "size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none",
                            isCollapsed ? "rtl:rotate-180" : "rotate-90",
                          )}
                        />
                        {group}
                        <span className="ms-auto text-xs font-normal text-muted-foreground">
                          {fields.length}
                        </span>
                      </button>
                    )}
                    {!isCollapsed && (
                      <div className={cn("pb-1", group !== "" && "ps-3")}>
                        {fields.map((column) => (
                          <ColumnToggleRow
                            key={column.id}
                            id={`columns-add-${column.id}`}
                            label={column.label}
                            checked={false}
                            onToggle={(checked) => toggle(column.id, checked)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
          {addCustomField}
        </div>
        <SheetFooter className="flex-row items-center gap-2 border-t px-4 py-3">
          <span className="me-auto text-sm text-muted-foreground">
            {text.count(draft.length, allColumns.length)}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {text.cancel}
          </Button>
          <Button onClick={apply}>{text.apply}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

type ColumnToggleRowProps = {
  id: string;
  label: string;
  checked: boolean;
  locked?: boolean;
  lockedLabel?: string;
  onToggle: (checked: boolean) => void;
  /** Leading slot, e.g. a drag handle. */
  handle?: React.ReactNode;
};

function ColumnToggleRow({
  id,
  label,
  checked,
  locked = false,
  lockedLabel,
  onToggle,
  handle,
}: ColumnToggleRowProps) {
  return (
    <div className="flex items-center gap-1 rounded-md hover:bg-muted/50">
      {handle}
      <label
        htmlFor={id}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5",
          locked ? "cursor-default" : "cursor-pointer",
        )}
      >
        <Checkbox
          id={id}
          checked={checked}
          disabled={locked}
          onCheckedChange={(nextChecked) => onToggle(nextChecked === true)}
        />
        <span className="truncate text-sm">{label}</span>
        {locked && (
          <LockIcon
            aria-label={lockedLabel}
            role="img"
            className="ms-auto size-3.5 shrink-0 text-muted-foreground"
          />
        )}
      </label>
    </div>
  );
}

function SortableColumnRow({
  column,
  reorderLabel,
  lockedLabel,
  onToggle,
}: {
  column: ColumnMeta;
  reorderLabel: string;
  lockedLabel: string;
  onToggle: (checked: boolean) => void;
}) {
  const locked = column.locked === true;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: column.id, disabled: locked });
  const style: React.CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    transition,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn("relative", isDragging && "z-10 bg-background shadow-md")}
    >
      <ColumnToggleRow
        id={`columns-in-table-${column.id}`}
        label={column.label}
        checked
        locked={locked}
        lockedLabel={lockedLabel}
        onToggle={onToggle}
        handle={
          <button
            type="button"
            disabled={locked}
            aria-label={reorderLabel}
            className="ms-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-30"
            {...attributes}
            {...listeners}
          >
            <GripVerticalIcon className="size-4" />
          </button>
        }
      />
    </div>
  );
}
