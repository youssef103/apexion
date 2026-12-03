"use client";

import { useTranslations } from "next-intl";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import {
  CopyIcon,
  EyeOffIcon,
  PaletteIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useRef } from "react";

const STICKY_COLORS = [
  "#fef3c7",
  "#bfdbfe",
  "#bbf7d0",
  "#fecaca",
  "#e0e7ff",
  "#cffafe",
  "#e5e7eb",
  "#d1fae5",
  "#ede9fe",
  "#fce7f3",
] as const;

export type StickyNoteData = {
  id: string;
  color: string;
  text: string;
  position: { x: number; y: number };
};

/** Draggable note card with vertical controls. Positions are absolute within
 * the builder's note surface; the drag updates the persisted document. */
export function StickyNoteCard({
  note,
  onUpdate,
  onDelete,
}: {
  note: StickyNoteData;
  onUpdate: (id: string, patch: Record<string, unknown>) => void;
  onDelete: (id: string) => void;
}) {
  const tA11y = useTranslations("a11y");
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
  } | null>(null);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: note.position.x,
      y: note.position.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const x = Math.max(0, state.x + event.clientX - state.startX);
    const y = Math.max(0, state.y + event.clientY - state.startY);
    onUpdate(note.id, { position: { x, y } });
  };
  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };

  return (
    <div
      className="absolute z-20 flex w-56 items-center"
      style={{ left: note.position.x, top: note.position.y }}
    >
      <div
        className="min-w-0 flex-1 rounded-md border shadow-md"
        style={{ backgroundColor: note.color }}
      >
        <div
          className="nodrag nopan flex cursor-grab items-center justify-between rounded-t-md border-b border-black/10 px-2 py-0.5 text-[10px] text-sticky-foreground active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Drag note"
        >
          <span>16px</span>
        </div>
        <textarea
          id={`sticky-${note.id}`}
          value={note.text}
          placeholder="Write something ..."
          aria-label={tA11y("stickyNoteText")}
          onChange={(event) => onUpdate(note.id, { text: event.target.value })}
          className="h-24 w-full resize-none bg-transparent p-2 text-[11px] leading-snug text-sticky-foreground outline-none placeholder:text-sticky-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      <div className="nodrag nopan ml-1 flex flex-col items-center justify-center gap-0.5 rounded-md border bg-background p-0.5 shadow-sm">
        <button
          type="button"
          title="Duplicate note"
          aria-label={tA11y("duplicateNote")}
          onClick={() => onUpdate(note.id, { id: crypto.randomUUID() })}
          className="rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <CopyIcon className="size-3" />
        </button>
        <button
          type="button"
          title="Edit note"
          aria-label={tA11y("editNote")}
          onClick={() => document.getElementById(`sticky-${note.id}`)?.focus()}
          className="rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <PencilIcon className="size-3" />
        </button>
        <button
          type="button"
          title="Delete note"
          aria-label={tA11y("deleteNote")}
          onClick={() => onDelete(note.id)}
          className="rounded p-0.5 text-muted-foreground hover:text-destructive"
        >
          <Trash2Icon className="size-3" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={tA11y("changeNoteColor")}
                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
              />
            }
          >
            <PaletteIcon className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="grid w-32 grid-cols-5 gap-1 p-1.5"
          >
            {STICKY_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use color ${color}`}
                onClick={() => onUpdate(note.id, { color })}
                className="size-4 rounded-sm border-2"
                style={{ backgroundColor: color, borderColor: "var(--border)" }}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** Floating color palette shown on the left edge of both builder canvases. */
export function StickyPalette({
  onAdd,
  onToggle,
}: {
  onAdd: (color: string) => void;
  onToggle: () => void;
}) {
  return (
    <div className="absolute top-1/2 left-3 z-30 flex w-16 -translate-y-1/2 flex-col items-center gap-1.5 rounded-lg border bg-background p-2 shadow-md">
      <div className="grid grid-cols-2 gap-1.5">
        {STICKY_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Add sticky note ${color}`}
            title="Add sticky note"
            onClick={() => onAdd(color)}
            className="size-5 rounded-sm border-2 shadow-sm transition-transform hover:scale-110"
            style={{ backgroundColor: color, borderColor: "var(--border)" }}
          />
        ))}
      </div>
      <Button
        variant="outline"
        size="sm"
        className="mt-1 h-auto px-1 py-0.5 text-[10px]"
        onClick={onToggle}
      >
        <EyeOffIcon className="size-2.5" /> Hide notes
      </Button>
    </div>
  );
}
