"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  DASHBOARD_LIBRARY_WIDGETS,
  dashboardWidgetSpanSchema,
} from "@systemcraft/shared";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type CSSProperties, type ReactNode } from "react";
import {
  dashboardPreset,
  reorderDashboardWidgets,
  type DashboardWidget,
} from "@/lib/dashboard/widget-layout";

type WidgetId = DashboardWidget["id"];

const trackPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCenter(args);
};

function WidgetFrame({
  widget,
  editing,
  pending,
  children,
  before,
  after,
  onMove,
  onChange,
}: {
  widget: DashboardWidget;
  editing: boolean;
  pending: boolean;
  children: ReactNode;
  before?: WidgetId;
  after?: WidgetId;
  onMove: (target: WidgetId) => void;
  onChange: (patch: Partial<Pick<DashboardWidget, "span" | "visible">>) => void;
}) {
  const t = useTranslations("dashboard.overview");
  const label = t(`widget.${widget.id}`);
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widget.id, disabled: !editing || pending });
  const widths = {
    "1": t("editor.width1"),
    "2": t("editor.width2"),
    "3": t("editor.width3"),
    "4": t("editor.width4"),
  };
  const style = {
    "--widget-span": `span ${widget.span}`,
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    transition,
  } as CSSProperties;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-dragging={isDragging || undefined}
      className="relative min-w-0 data-[dragging]:z-10 motion-reduce:transition-none! @3xl/dashboard:[grid-column:var(--widget-span)]"
    >
      {editing ? (
        <fieldset
          disabled={pending}
          className="mb-3 flex min-w-0 flex-wrap items-center gap-1 rounded-xl border bg-card p-1.5 shadow-sm data-[dragging]:border-primary"
          data-dragging={isDragging || undefined}
        >
          <Button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            type="button"
            size="icon-sm"
            variant="ghost"
            className="cursor-grab touch-none active:cursor-grabbing"
            aria-label={t("editor.drag", { widget: label })}
          >
            <GripVerticalIcon aria-hidden />
          </Button>
          <span className="me-auto pe-1 text-sm font-medium">{label}</span>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={!before}
            onClick={() => before && onMove(before)}
            aria-label={t("editor.moveEarlier", { widget: label })}
            title={t("moveUp")}
          >
            <ChevronUpIcon aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={!after}
            onClick={() => after && onMove(after)}
            aria-label={t("editor.moveLater", { widget: label })}
            title={t("moveDown")}
          >
            <ChevronDownIcon aria-hidden />
          </Button>
          <Select
            disabled={pending}
            items={widths}
            value={String(widget.span)}
            onValueChange={(value) => {
              const span = dashboardWidgetSpanSchema.safeParse(Number(value));
              if (span.success) onChange({ span: span.data });
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={t("editor.width", { widget: label })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(widths).map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t("editor.hide", { widget: label })}
            title={t("editor.hide", { widget: label })}
            onClick={() => onChange({ visible: false })}
          >
            <EyeOffIcon aria-hidden />
          </Button>
        </fieldset>
      ) : null}
      {children}
    </div>
  );
}

export function DashboardWidgetGrid({
  widgets,
  content,
  editing,
  pending,
  availability,
  onEdit,
  onChange,
}: {
  widgets: DashboardWidget[];
  content: Record<WidgetId, ReactNode>;
  editing: boolean;
  pending: boolean;
  availability: Partial<Record<WidgetId, boolean>>;
  onEdit?: () => void;
  onChange: (widgets: DashboardWidget[]) => void;
}) {
  const t = useTranslations("dashboard.overview");
  const id = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const visible = widgets.filter((widget) => widget.visible);
  const editable = editing && !pending;
  const patch = (
    id: WidgetId,
    update: Partial<Pick<DashboardWidget, "span" | "visible">>,
  ) =>
    onChange(
      widgets.map((widget) =>
        widget.id === id ? { ...widget, ...update } : widget,
      ),
    );
  const move = (from: WidgetId, to: WidgetId) =>
    onChange(reorderDashboardWidgets(widgets, from, to));
  const widgetName = (id: string | number) => {
    const widget = widgets.find((entry) => entry.id === id);
    return widget ? t(`widget.${widget.id}`) : "";
  };
  const libraryIds = new Set<WidgetId>(DASHBOARD_LIBRARY_WIDGETS);
  const hiddenAvailable = widgets.some(
    (widget) => !widget.visible && availability[widget.id] !== false,
  );

  function visibilityButton(widget: DashboardWidget) {
    const unavailable = availability[widget.id] === false;
    return (
      <Button
        key={widget.id}
        id={`${id}-visibility-${widget.id}`}
        type="button"
        size="sm"
        variant={widget.visible ? "secondary" : "outline"}
        disabled={!editable || (unavailable && !widget.visible)}
        aria-pressed={widget.visible}
        title={unavailable ? t("activity.unavailable") : undefined}
        onClick={() => patch(widget.id, { visible: !widget.visible })}
      >
        {widget.visible ? (
          <EyeIcon aria-hidden data-icon="inline-start" />
        ) : (
          <EyeOffIcon aria-hidden data-icon="inline-start" />
        )}
        {t(`widget.${widget.id}`)}
      </Button>
    );
  }

  return (
    <div className="@container/dashboard col-span-full space-y-5">
      {editing ? (
        <section
          aria-labelledby={`${id}-widgets`}
          className="space-y-4 rounded-xl border bg-muted/30 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 id={`${id}-widgets`} className="text-sm font-semibold">
                {t("editor.widgets")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t("editor.hint")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!editable}
                onClick={() => onChange(dashboardPreset("overview"))}
              >
                {t("editor.overviewPreset")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!editable}
                onClick={() => onChange(dashboardPreset("sales"))}
              >
                {t("editor.salesPreset")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!editable}
                onClick={() => onChange(dashboardPreset("default"))}
              >
                {t("editor.reset")}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {widgets
              .filter((widget) => !libraryIds.has(widget.id))
              .map(visibilityButton)}
            {hiddenAvailable ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!editable}
                onClick={() =>
                  onChange(
                    widgets.map((widget) => ({
                      ...widget,
                      visible:
                        widget.visible || availability[widget.id] !== false,
                    })),
                  )
                }
              >
                {t("editor.showAll")}
              </Button>
            ) : null}
            <span
              className="ms-auto text-xs text-muted-foreground"
              aria-live="polite"
            >
              {t("editor.visibleCount", {
                count: visible.length,
                total: widgets.length,
              })}
            </span>
          </div>
          <div className="space-y-2 border-t pt-3">
            <h3 className="text-sm font-medium">{t("editor.library")}</h3>
            <p className="text-xs text-muted-foreground">
              {t("editor.libraryHint")}
            </p>
            <div className="flex flex-wrap gap-2">
              {widgets
                .filter((widget) => libraryIds.has(widget.id))
                .map(visibilityButton)}
            </div>
          </div>
        </section>
      ) : null}

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="font-medium">{t("editor.empty")}</p>
          {editing || onEdit ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {t(editing ? "editor.emptyEditing" : "editor.emptyHint")}
            </p>
          ) : null}
          {!editing && onEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-4"
              onClick={onEdit}
            >
              {t("editDashboard")}
            </Button>
          ) : null}
        </div>
      ) : (
        <DndContext
          id={id}
          sensors={sensors}
          collisionDetection={trackPointer}
          accessibility={{
            screenReaderInstructions: { draggable: t("editor.keyboard") },
            announcements: {
              onDragStart: ({ active }) =>
                t("editor.pickedUp", { widget: widgetName(active.id) }),
              onDragOver: ({ active, over }) =>
                over && active.id !== over.id
                  ? t("editor.over", {
                      widget: widgetName(active.id),
                      target: widgetName(over.id),
                    })
                  : undefined,
              onDragEnd: ({ active, over }) =>
                over
                  ? t("editor.dropped", { widget: widgetName(active.id) })
                  : t("editor.cancelledDrag"),
              onDragCancel: () => t("editor.cancelledDrag"),
            },
          }}
          onDragEnd={({ active, over }) => {
            if (!editable || !over) return;
            const from = visible.find((widget) => widget.id === active.id);
            const target = visible.find((widget) => widget.id === over.id);
            if (from && target) move(from.id, target.id);
          }}
        >
          <SortableContext
            items={visible.map((widget) => widget.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-7 @3xl/dashboard:grid-cols-4">
              {visible.map((widget, index) => (
                <WidgetFrame
                  key={widget.id}
                  widget={widget}
                  editing={editing}
                  pending={pending}
                  before={visible[index - 1]?.id}
                  after={visible[index + 1]?.id}
                  onMove={(target) => {
                    if (editable) move(widget.id, target);
                  }}
                  onChange={(changes) => {
                    if (!editable) return;
                    if (changes.visible === false)
                      document
                        .getElementById(`${id}-visibility-${widget.id}`)
                        ?.focus();
                    patch(widget.id, changes);
                  }}
                >
                  {content[widget.id]}
                </WidgetFrame>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
