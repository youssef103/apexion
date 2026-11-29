"use client";

import { GripHorizontalIcon } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type DragStart = {
  pointerX: number;
  pointerY: number;
  offset: { x: number; y: number };
  dockRect: DOMRect;
  canvasRect: DOMRect;
};

/**
 * A floating canvas tool (zoom bar, minimap) that the user can move. It starts
 * at its anchor class and is kept inside the canvas. Only the grip handle
 * starts a drag, so panning the canvas still works everywhere else.
 */
export function CanvasDock({
  label,
  anchorClassName,
  children,
}: {
  label: string;
  anchorClassName: string;
  children: ReactNode;
}) {
  const dockRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragStart | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    const dock = dockRef.current;
    const canvas = dock?.offsetParent;
    if (!dock || !(canvas instanceof HTMLElement)) return;
    drag.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      offset,
      dockRect: dock.getBoundingClientRect(),
      canvasRect: canvas.getBoundingClientRect(),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = drag.current;
    if (!start) return;
    const { dockRect, canvasRect } = start;
    const left = Math.min(
      Math.max(
        dockRect.left + (event.clientX - start.pointerX),
        canvasRect.left,
      ),
      canvasRect.right - dockRect.width,
    );
    const top = Math.min(
      Math.max(dockRect.top + (event.clientY - start.pointerY), canvasRect.top),
      canvasRect.bottom - dockRect.height,
    );
    setOffset({
      x: start.offset.x + (left - dockRect.left),
      y: start.offset.y + (top - dockRect.top),
    });
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      ref={dockRef}
      className={cn(
        "nodrag nopan absolute z-10 flex flex-col overflow-hidden rounded-lg border bg-background shadow-sm",
        anchorClassName,
      )}
      style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
    >
      <button
        type="button"
        aria-label={label}
        title={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="flex h-4 cursor-grab touch-none items-center justify-center border-b text-muted-foreground transition-colors hover:text-foreground active:cursor-grabbing"
      >
        <GripHorizontalIcon className="size-3.5" aria-hidden="true" />
      </button>
      {children}
    </div>
  );
}
