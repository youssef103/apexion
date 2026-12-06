"use client";

import {
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DndContextProps,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { findBlockLocation, type BlockType } from "../page-builder-blocks";
import { dropTargetFor, type InsertTarget } from "../page-builder-state";
import { PALETTE_DRAG_PREFIX } from "./palette";
import { sortableContainerId } from "./sortable-ids";
import type { BuilderActions } from "./types";

/**
 * Collision detection for the canvas: find the column under the pointer, then
 * the nearest block inside it; an empty column or the gap resolves to the
 * column itself. Falls back to the closest droppable anywhere.
 */
export const canvasCollision: CollisionDetection = (args) => {
  const columns = args.droppableContainers.filter((container) => String(container.id).startsWith("col:"));
  const hits = pointerWithin({ ...args, droppableContainers: columns });
  const column = hits[0];
  if (column) {
    const inside = args.droppableContainers.filter((container) => {
      const sortable = container.data.current?.sortable as { containerId?: string } | undefined;
      return sortable?.containerId === sortableContainerId(String(column.id).slice("col:".length));
    });
    if (inside.length > 0) {
      const nearest = closestCenter({ ...args, droppableContainers: inside });
      if (nearest.length > 0) return nearest;
    }
    return [column];
  }
  return closestCenter(args);
};

/** Localized instructions and announcements for screen readers during a drag. */
export function useDndAccessibility(): DndContextProps["accessibility"] {
  const t = useTranslations("sites");
  return useMemo(
    () => ({
      screenReaderInstructions: { draggable: t("builder.dnd.instructions") },
      announcements: {
        onDragStart: () => t("builder.dnd.picked"),
        onDragOver: () => t("builder.dnd.over"),
        onDragEnd: () => t("builder.dnd.dropped"),
        onDragCancel: () => t("builder.dnd.cancelled"),
      },
    }),
    [t],
  );
}

/**
 * Drag handling for the canvas: reordering blocks and dropping palette items.
 * Pointer drags start after 5px so clicks still select; the keyboard sensor uses
 * Space only, leaving Enter free to add a palette item.
 */
export function useBuilderDnd(actions: BuilderActions) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );
  const [paletteType, setPaletteType] = useState<BlockType | null>(null);

  const onDragStart = ({ active }: DragStartEvent) => {
    const id = String(active.id);
    setPaletteType(id.startsWith(PALETTE_DRAG_PREFIX) ? (id.slice(PALETTE_DRAG_PREFIX.length) as BlockType) : null);
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setPaletteType(null);
    const page = actions.getPage();
    if (!page || !over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;
    let target = dropTargetFor(page, overId);
    if (!target) return;

    // Dropping on the lower half of a block in another list lands after it.
    const translated = active.rect.current.translated;
    const below =
      translated !== null && translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
    const fromPalette = activeId.startsWith(PALETTE_DRAG_PREFIX);
    const sameColumn =
      !fromPalette &&
      target.columnId !== undefined &&
      findBlockLocation(page, activeId)?.columnId === target.columnId;
    if (target.index !== undefined && below && !sameColumn) {
      target = { ...target, index: target.index + 1 } as InsertTarget;
    }

    if (fromPalette) actions.addBlock(activeId.slice(PALETTE_DRAG_PREFIX.length) as BlockType, target);
    else actions.moveBlockTo(activeId, target);
  };

  return {
    sensors,
    paletteType,
    onDragStart,
    onDragEnd,
    onDragCancel: () => setPaletteType(null),
  };
}
