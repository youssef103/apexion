"use client";

import { useSortable } from "@dnd-kit/sortable";
import { EyeOffIcon, LockIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useContext, useMemo } from "react";
import type { StyleBreakpoint } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import type { BuilderBlock } from "../page-builder-blocks";
import { blockLayerName, isBlockLocked } from "../page-builder-content";
import { breakpointDevice, isHiddenAt } from "../page-builder-style";
import { BlockPreview } from "./block-preview";
import { useBlockLabel } from "./block-meta";
import { visitorOutcome } from "@/lib/sites/merge-publish";
import { CanvasLookupsContext, MergePreviewContext, useBuilderActions } from "./contexts";
import { BlockToolbar } from "./floating-toolbar";

/**
 * One block on the canvas. Memoized on (block, breakpoint, selected), so typing
 * in the inspector re-renders only the block being edited.
 */
export const CanvasBlock = memo(function CanvasBlock({
  block,
  breakpoint,
  selected,
  sectionId,
}: {
  block: BuilderBlock;
  breakpoint: StyleBreakpoint;
  selected: boolean;
  sectionId: string | null;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const blockLabel = useBlockLabel();
  const lookups = useContext(CanvasLookupsContext);
  const { published } = useContext(MergePreviewContext);
  // What visitors will see for fields only a contact can fill (the published view shows it directly).
  const outcome = useMemo(
    () => (published ? "none" : visitorOutcome(block)),
    [block, published],
  );
  const locked = isBlockLocked(block);
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id, disabled: locked });
  const scope = block.type === "spacer" ? "spacer" : "block";
  const hidden = isHiddenAt(block.settings, breakpoint, scope);
  const stepId = block.settings["stepId"];
  const name = blockLayerName(block, blockLabel(block.type));

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        transition,
      }}
      tabIndex={0}
      role="group"
      aria-label={name}
      data-block-id={block.id}
      data-selected={selected || undefined}
      onPointerDown={locked ? undefined : (listeners?.onPointerDown as React.PointerEventHandler<HTMLDivElement> | undefined)}
      onFocus={(event) => {
        if (event.target === event.currentTarget) actions.selectBlock(block.id);
      }}
      onClick={(event) => {
        event.stopPropagation();
        actions.selectBlock(block.id);
      }}
      className={cn(
        "sc-block group/block relative cursor-pointer rounded-sm outline-offset-2 outline-primary focus-visible:outline-2",
        selected ? "outline-2" : "hover:outline-1 hover:outline-primary/50",
        isDragging && "z-10 opacity-60",
      )}
    >
      {selected ? (
        <BlockToolbar
          block={block}
          sectionId={sectionId}
          breakpoint={breakpoint}
          setActivatorNodeRef={setActivatorNodeRef}
          dragAttributes={attributes}
          dragListeners={listeners}
        />
      ) : null}
      {hidden || locked || stepId || outcome !== "none" ? (
        <div className="pointer-events-none absolute -top-2.5 end-1 z-20 flex gap-1">
          {hidden ? (
            <span className="inline-flex items-center gap-1 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-white">
              <EyeOffIcon className="size-3" aria-hidden />
              {t("builder.responsive.hiddenBadge", {
                device: t(`editor.device.${breakpointDevice(breakpoint)}`),
              })}
            </span>
          ) : null}
          {locked ? (
            <span className="inline-flex items-center rounded bg-zinc-900 p-1 text-white" title={t("builder.layersPanel.lock")}>
              <LockIcon className="size-3" aria-hidden />
              <span className="sr-only">{t("builder.layersPanel.lock")}</span>
            </span>
          ) : null}
          {outcome !== "none" ? (
            <span
              title={t(outcome === "empty" ? "builder.merge.chipEmptyHint" : "builder.merge.chipFallbackHint")}
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-medium",
                outcome === "empty" ? "bg-amber-100 text-amber-900" : "bg-zinc-100 text-zinc-600",
              )}
            >
              {t(outcome === "empty" ? "builder.merge.chipEmpty" : "builder.merge.chipFallback")}
            </span>
          ) : null}
          {stepId ? (
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
              {t("builder.linkedStep", { name: lookups.steps[stepId] ?? t("builder.missingStep") })}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className={cn("pointer-events-none select-none", hidden && "opacity-40")}>
        <BlockPreview block={block} breakpoint={breakpoint} />
      </div>
    </div>
  );
});
