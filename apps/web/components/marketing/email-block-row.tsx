"use client";

import { useSortable } from "@dnd-kit/sortable";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import type {
  EmailColumnsBlock,
  EmailLeafBlock,
  EmailTemplateBlock,
} from "@systemcraft/shared";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookmarkPlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { BlockFields } from "./email-block-fields";
import { BLOCK_META, LEAF_BLOCKS, summarize } from "./email-block-meta";
import { MAX_CELL_BLOCKS } from "./email-block-tree";
import { focusKey, useEmailEditor } from "./email-editor-context";

/** `Alt+↑/↓` move, `Ctrl/Cmd+D` duplicate, `Delete` remove (on the row header only). */
function rowShortcuts(
  event: KeyboardEvent,
  id: string,
  actions: ReturnType<typeof useEmailEditor>,
) {
  const target = event.target as HTMLElement;
  const inField = target.matches("input, textarea, [contenteditable]");
  if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    event.stopPropagation();
    actions.move(id, event.key === "ArrowUp" ? -1 : 1);
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    event.stopPropagation();
    actions.duplicate(id);
    return;
  }
  if (event.key === "Delete" && !inField && target.tagName === "BUTTON") {
    event.preventDefault();
    event.stopPropagation();
    actions.remove(id);
  }
}

function ActionBar({
  block,
  index,
  count,
  cell,
}: {
  block: EmailTemplateBlock;
  index: number;
  count: number;
  cell?: { index: number; count: number };
}) {
  const t = useTranslations("marketing");
  const actions = useEmailEditor();
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={t("emails.moveBlockUp")}
        data-focus-key={focusKey(block.id, "up")}
        disabled={index === 0}
        onClick={() => actions.move(block.id, -1)}
      >
        <ArrowUpIcon className="size-4" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={t("emails.moveBlockDown")}
        data-focus-key={focusKey(block.id, "down")}
        disabled={index >= count - 1}
        onClick={() => actions.move(block.id, 1)}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
      {cell ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={t("emails.builder.moveToPreviousColumn")}
            data-focus-key={focusKey(block.id, "cell-prev")}
            disabled={cell.index === 0}
            onClick={() => actions.moveToCell(block.id, -1)}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={t("emails.builder.moveToNextColumn")}
            data-focus-key={focusKey(block.id, "cell-next")}
            disabled={cell.index >= cell.count - 1}
            onClick={() => actions.moveToCell(block.id, 1)}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </>
      ) : null}
      {actions.saveAsBlock ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ms-auto"
          onClick={() => actions.saveAsBlock?.(block.id)}
        >
          <BookmarkPlusIcon className="size-4" />
          {t("emails.builder.saveBlock")}
        </Button>
      ) : null}
    </div>
  );
}

function ColumnsEditor({ block }: { block: EmailColumnsBlock }) {
  const t = useTranslations("marketing");
  const actions = useEmailEditor();
  return (
    <div className="grid gap-3">
      <div
        role="group"
        aria-label={t("emails.builder.columnsCount")}
        className="flex items-center gap-1"
      >
        <span className="me-2 text-sm text-muted-foreground">
          {t("emails.builder.columnsCount")}
        </span>
        {([2, 3] as const).map((count) => (
          <Button
            key={count}
            type="button"
            size="sm"
            variant={block.cells.length === count ? "default" : "outline"}
            aria-pressed={block.cells.length === count}
            onClick={() => actions.setColumnCount(block.id, count)}
          >
            {count}
          </Button>
        ))}
      </div>
      <div className="grid gap-3">
        {block.cells.map((cell, cellIndex) => (
          <section
            // Cells have no id of their own; position is their identity.
            key={cellIndex}
            aria-label={t("emails.builder.columnN", { n: cellIndex + 1 })}
            className="rounded-lg border bg-muted/30 p-2"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-xs font-medium text-muted-foreground">
                {t("emails.builder.columnN", { n: cellIndex + 1 })}
              </h4>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={cell.length >= MAX_CELL_BLOCKS}
                      aria-label={t("emails.builder.addToColumn", {
                        n: cellIndex + 1,
                      })}
                    />
                  }
                >
                  <PlusIcon className="size-4" />
                  {t("emails.builder.addBlockShort")}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {LEAF_BLOCKS.map((option) => (
                    <DropdownMenuItem
                      key={option.type}
                      onSelect={() =>
                        actions.addToCell(block.id, cellIndex, option.type)
                      }
                    >
                      <option.icon className="size-4" />
                      {t(`emails.${option.labelKey}`)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {cell.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                {t("emails.builder.columnEmpty")}
              </p>
            ) : (
              <ol className="flex flex-col gap-2">
                {cell.map((child, index) => (
                  <BlockRow
                    key={child.id}
                    block={child}
                    index={index}
                    count={cell.length}
                    cell={{
                      index: cellIndex,
                      count: block.cells.length,
                      parentId: block.id,
                    }}
                  />
                ))}
              </ol>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

type RowProps = {
  block: EmailTemplateBlock;
  index: number;
  count: number;
  /** Set for blocks that live inside a column cell. */
  cell?: { index: number; count: number; parentId: string };
  /** Drag wiring, only for top-level rows. Built next to `useSortable`. */
  drag?: {
    rowRef: (node: HTMLElement | null) => void;
    style: CSSProperties;
    dragging: boolean;
    handle: ReactNode;
  };
};

/** One block, collapsed to a summary or expanded into its editing fields. */
export function BlockRow({ block, index, count, cell, drag }: RowProps) {
  const t = useTranslations("marketing");
  const actions = useEmailEditor();
  const meta = BLOCK_META.get(block.type)!;
  const Icon = meta.icon;
  const label = t(`emails.${meta.labelKey}`);
  const selected = actions.selectedId === block.id;
  const open = actions.isOpen(block);
  const summary = summarize(block);
  const hasFields = block.type !== "divider";

  return (
    <li
      id={`email-block-${block.id}`}
      ref={drag?.rowRef}
      onKeyDown={(event) => rowShortcuts(event, block.id, actions)}
      style={drag?.style}
      className={cn(
        "rounded-xl border bg-card text-card-foreground motion-reduce:transition-none",
        selected ? "border-primary shadow-sm" : "hover:border-foreground/25",
        drag?.dragging && "relative z-10 opacity-60",
      )}
    >
      <div className="flex items-center gap-1 p-2">
        {drag?.handle}
        <button
          type="button"
          aria-expanded={open}
          data-focus-key={focusKey(block.id, "header")}
          onClick={() =>
            // Closing a nested block falls back to its column layout so the
            // parent does not collapse out from under the author.
            actions.select(
              open && selected ? (cell?.parentId ?? null) : block.id,
            )
          }
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Icon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="text-sm font-medium">{label}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {summary || (hasFields ? t("emails.blockEmpty") : "")}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {index + 1}
          </span>
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("emails.duplicateBlock")}
          onClick={() => actions.duplicate(block.id)}
        >
          <CopyIcon className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("emails.removeBlock")}
          data-focus-key={focusKey(block.id, "remove")}
          onClick={() => actions.remove(block.id)}
        >
          <Trash2Icon className="size-4" />
        </Button>
      </div>
      {open ? (
        <div className="border-t p-3">
          <ActionBar block={block} index={index} count={count} cell={cell} />
          {block.type === "columns" ? (
            <ColumnsEditor block={block} />
          ) : (
            <BlockFields
              block={block as EmailLeafBlock}
              update={(patch) => actions.update(block.id, patch)}
            />
          )}
        </div>
      ) : null}
    </li>
  );
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

export function SortableBlockRow(props: Omit<RowProps, "drag">) {
  const t = useTranslations("marketing");
  const reducedMotion = usePrefersReducedMotion();
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props.block.id,
    // dnd-kit writes its transition inline, so CSS motion-reduce can't reach it.
    transition: reducedMotion ? null : undefined,
  });
  const label = t(`emails.${BLOCK_META.get(props.block.type)!.labelKey}`);
  return (
    <BlockRow
      {...props}
      drag={{
        rowRef: setNodeRef,
        dragging: isDragging,
        style: {
          transform: transform
            ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
            : undefined,
          transition: reducedMotion ? undefined : transition,
        },
        handle: (
          <button
            ref={setActivatorNodeRef}
            type="button"
            aria-label={t("emails.dragBlock", { name: label })}
            className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVerticalIcon className="size-4" />
          </button>
        ),
      }}
    />
  );
}
