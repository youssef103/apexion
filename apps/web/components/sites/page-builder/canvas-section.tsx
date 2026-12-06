"use client";

import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { EyeOffIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useMemo, type CSSProperties } from "react";
import { resolveStyle, styleToReactCss, type StyleBreakpoint } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import type { BuilderBlock, BuilderSection } from "../page-builder-blocks";
import { breakpointDevice, isHiddenAt } from "../page-builder-style";
import { CanvasBlock } from "./canvas-block";
import { useBuilderActions } from "./contexts";
import { sortableContainerId } from "./sortable-ids";
import { SectionToolbar } from "./floating-toolbar";
import { AddBlockMenu, InsertPopover } from "./insert-menus";

/** Sortable block list for one column, or for a flat (section-less) page when `sectionId` is null. */
export function BlockList({
  blocks,
  breakpoint,
  selectedBlockId,
  sectionId,
  columnId,
}: {
  blocks: BuilderBlock[];
  breakpoint: StyleBreakpoint;
  selectedBlockId: string | null;
  sectionId: string | null;
  columnId: string | null;
}) {
  const ids = useMemo(() => blocks.map((block) => block.id), [blocks]);
  return (
    <SortableContext id={columnId ? sortableContainerId(columnId) : "blocks-flat"} items={ids} strategy={verticalListSortingStrategy}>
      {blocks.map((block) => (
        <CanvasBlock
          key={block.id}
          block={block}
          breakpoint={breakpoint}
          selected={block.id === selectedBlockId}
          sectionId={sectionId}
        />
      ))}
    </SortableContext>
  );
}

const CanvasColumn = memo(function CanvasColumn({
  sectionId,
  columnId,
  blocks,
  breakpoint,
  selected,
  selectedBlockId,
}: {
  sectionId: string;
  columnId: string;
  blocks: BuilderBlock[];
  breakpoint: StyleBreakpoint;
  selected: boolean;
  selectedBlockId: string | null;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const { setNodeRef, isOver } = useDroppable({ id: `col:${columnId}`, data: { sectionId } });
  const target = { sectionId, columnId };
  return (
    <div
      ref={setNodeRef}
      data-column-id={columnId}
      onClick={(event) => {
        event.stopPropagation();
        actions.selectColumn(sectionId, columnId);
      }}
      className={cn(
        "site-column group/column relative rounded-sm outline-offset-2 outline-primary/40",
        selected
          ? "outline-2 outline-dashed"
          : isOver
            ? "outline-2 outline-dashed outline-primary"
            : "group-hover/section:outline-1 group-hover/section:outline-dashed",
      )}
    >
      {/* First in the DOM so the published `:last-child` margin rule still hits the last block. */}
      {blocks.length > 0 ? (
        <div className="pointer-events-none absolute inset-x-0 -bottom-3 z-20 flex justify-center">
          <InsertPopover
            label={t("builder.insert.addElement")}
            trigger={<PlusIcon className="size-3" aria-hidden />}
            className="pointer-events-auto grid size-5 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm outline-none transition-opacity duration-150 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none pointer-fine:opacity-0 group-hover/column:opacity-100"
          >
            {(close) => <AddBlockMenu target={target} close={close} />}
          </InsertPopover>
        </div>
      ) : null}
      {blocks.length === 0 ? (
        <InsertPopover
          label={t("builder.insert.addElement")}
          className="sc-empty-slot grid w-full place-items-center rounded-md border border-dashed border-zinc-300 text-xs text-zinc-500 outline-none hover:text-zinc-900 focus-visible:ring-3 focus-visible:ring-ring/50"
          trigger={<span className="inline-flex items-center gap-1"><PlusIcon className="size-3.5" aria-hidden />{t("builder.emptyColumn")}</span>}
        >
          {(close) => <AddBlockMenu target={target} close={close} />}
        </InsertPopover>
      ) : null}
      <BlockList blocks={blocks} breakpoint={breakpoint} selectedBlockId={selectedBlockId} sectionId={sectionId} columnId={columnId} />
    </div>
  );
});

/** A section on the canvas, rendered with the published markup and classes. */
export const CanvasSection = memo(function CanvasSection({
  section,
  index,
  count,
  breakpoint,
  selected,
  selectedColumnId,
  selectedBlockId,
}: {
  section: BuilderSection;
  index: number;
  count: number;
  breakpoint: StyleBreakpoint;
  selected: boolean;
  /** Only set for the section that holds the selection, so others skip re-rendering. */
  selectedColumnId: string | null;
  selectedBlockId: string | null;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const style = styleToReactCss(section.settings, breakpoint, "section", { includeHidden: false });
  const hidden = isHiddenAt(section.settings, breakpoint, "section");
  // The publisher gives sections with a surface or vertical padding side padding too.
  const surfaced = ["background", "paddingY", "backgroundImage"].some(
    (prop) => prop in resolveStyle(section.settings, "phone", "section"),
  );
  const containsSelection = selectedBlockId !== null || selectedColumnId !== null;
  return (
    <div
      data-section-id={section.id}
      aria-label={section.name}
      role="group"
      style={style as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        actions.selectSection(section.id);
      }}
      className={cn(
        "site-section group/section relative outline-offset-2 outline-primary",
        surfaced && "is-styled",
        selected ? "outline-2" : "hover:outline-1 hover:outline-primary/40",
      )}
    >
      <SectionToolbar
        section={section}
        index={index}
        count={count}
        breakpoint={breakpoint}
        visible={selected && !containsSelection}
      />
      {hidden ? (
        <span className="pointer-events-none absolute -top-2.5 end-1 z-20 inline-flex items-center gap-1 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-white">
          <EyeOffIcon className="size-3" aria-hidden />
          {t("builder.responsive.hiddenBadge", { device: t(`editor.device.${breakpointDevice(breakpoint)}`) })}
        </span>
      ) : null}
      <div
        className={cn("site-columns", hidden && "opacity-40")}
        style={{ "--cols": section.columns.length } as CSSProperties}
      >
        {section.columns.map((column) => (
          <CanvasColumn
            key={column.id}
            sectionId={section.id}
            columnId={column.id}
            blocks={column.blocks}
            breakpoint={breakpoint}
            selected={column.id === selectedColumnId}
            selectedBlockId={selectedBlockId}
          />
        ))}
      </div>
    </div>
  );
});
