"use client";

import { DndContext, DragOverlay } from "@dnd-kit/core";
import { IconButton } from "@systemcraft/design-system/components";
import { PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { sitePageBlocks } from "@systemcraft/shared";
import { BLOCK_ICONS, useBlockLabel } from "./page-builder/block-meta";
import { Canvas } from "./page-builder/canvas";
import {
  BuilderActionsContext,
  BuilderApiContext,
  BuilderDataContext,
  BuilderViewContext,
  CanvasLookupsContext,
  ExtensionsContext,
  type CanvasLookups,
} from "./page-builder/contexts";
import { Inspector } from "./page-builder/inspector";
import { LeftRail } from "./page-builder/left-rail";
import type { PageBuilderProps } from "./page-builder/types";
import {
  canvasCollision,
  useBuilderDnd,
  useDndAccessibility,
} from "./page-builder/use-builder-dnd";
import { useBuilderData, usePageBuilder } from "./page-builder/use-page-builder";

export type {
  BuilderApi,
  BuilderRailTab,
  PageBuilderExtensions,
  PageBuilderProps,
} from "./page-builder/types";

/**
 * The page builder for funnels and websites: a left rail (add, layers, pages),
 * the canvas that renders blocks with the published look, and an inspector.
 *
 * State and mutations live in `usePageBuilder`; pure page logic lives in
 * `page-builder-state.ts`, `page-builder-style.ts` and `page-builder-content.ts`.
 * Pass `extensions` to add left-rail tabs and toolbar or insert-menu actions.
 */
export function PageBuilder(props: PageBuilderProps) {
  const t = useTranslations("sites");
  const blockLabel = useBlockLabel();
  const { view, actions, api } = usePageBuilder(props);
  const dnd = useBuilderDnd(actions);
  const accessibility = useDndAccessibility();
  const rootRef = useRef<HTMLDivElement>(null);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const { active, pages } = view;
  const hasFormBlock = active ? sitePageBlocks(active).some((block) => block.type === "form") : false;
  const data = useBuilderData(hasFormBlock);

  const stepsKey = JSON.stringify(pages.map((page) => [page.id, page.name]));
  const steps = useMemo(
    () => Object.fromEntries(JSON.parse(stepsKey) as [string, string][]),
    [stepsKey],
  );
  const lookups: CanvasLookups = useMemo(
    () => ({
      forms: Object.fromEntries(data.forms.map((form) => [form.id, form.name])),
      timers: Object.fromEntries(data.timers.map((timer) => [timer.id, timer.name])),
      steps,
    }),
    [data.forms, data.timers, steps],
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='listbox'], [role='menu']")) {
      return;
    }
    if (event.key === "?" && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      setShortcutsOpen((open) => !open);
      return;
    }
    if (event.key === "Escape") {
      actions.clearSelection();
      return;
    }
    // Element shortcuts only fire from the canvas, the layers tree or the builder itself,
    // so Delete on an inspector button never removes the selected block.
    const inScope =
      target === event.currentTarget || target.closest("[data-builder-canvas], [role='tree']") !== null;
    if (!inScope || !view.selection) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (event.key === "Delete" || event.key === "Backspace") {
      if (view.selection.kind !== "block") return;
      event.preventDefault();
      actions.deleteSelection();
      rootRef.current?.focus();
    } else if (mod && key === "d") {
      event.preventDefault();
      actions.duplicateSelection();
    } else if (mod && key === "c") {
      if (window.getSelection()?.toString()) return;
      event.preventDefault();
      actions.copySelection();
    } else if (mod && key === "v") {
      event.preventDefault();
      actions.pasteSelection();
    } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      actions.moveSelection(event.key === "ArrowUp" ? -1 : 1);
    }
  };

  const overlayType = dnd.paletteType;
  const OverlayIcon = overlayType ? BLOCK_ICONS[overlayType] : null;

  return (
    <ExtensionsContext.Provider value={props.extensions}>
      <BuilderActionsContext.Provider value={actions}>
        <BuilderViewContext.Provider value={view}>
          <BuilderApiContext.Provider value={api}>
            <BuilderDataContext.Provider value={data}>
              <CanvasLookupsContext.Provider value={lookups}>
                <DndContext
                  id="page-builder-dnd"
                  sensors={dnd.sensors}
                  collisionDetection={canvasCollision}
                  accessibility={accessibility}
                  onDragStart={dnd.onDragStart}
                  onDragEnd={dnd.onDragEnd}
                  onDragCancel={dnd.onDragCancel}
                >
                  <div
                    ref={rootRef}
                    tabIndex={-1}
                    data-builder-root
                    onKeyDown={onKeyDown}
                    style={
                      {
                        "--builder-left": leftCollapsed ? "48px" : "280px",
                        "--builder-right": rightCollapsed ? "48px" : "320px",
                      } as CSSProperties
                    }
                    className={cn(
                      "grid overflow-hidden rounded-xl border bg-background outline-none",
                      "lg:h-[calc(100dvh-15rem)] lg:min-h-[640px] lg:grid-cols-[var(--builder-left)_minmax(0,1fr)_var(--builder-right)]",
                    )}
                  >
                    <aside
                      className="flex max-h-[28rem] min-h-0 flex-col border-b lg:max-h-none lg:border-e lg:border-b-0"
                      aria-label={t("builder.rail.label")}
                    >
                      <LeftRail
                        collapsed={leftCollapsed}
                        onToggle={() => setLeftCollapsed((collapsed) => !collapsed)}
                      />
                    </aside>
                    <section className="flex min-h-[28rem] min-w-0 flex-col" aria-label={t("builder.canvas.label")}>
                      <Canvas
                        zoom={props.zoom}
                        shortcutsOpen={shortcutsOpen}
                        onShortcutsOpenChange={setShortcutsOpen}
                      />
                    </section>
                    <aside
                      className="flex min-h-0 flex-col border-t lg:border-s lg:border-t-0"
                      aria-label={t("builder.elementSettings")}
                    >
                      <div className={cn("flex h-12 shrink-0 items-center border-b px-2", rightCollapsed ? "justify-center" : "justify-end")}>
                        <IconButton
                          size="icon-sm"
                          label={rightCollapsed ? t("builder.expandSettings") : t("builder.collapseSettings")}
                          onClick={() => setRightCollapsed((collapsed) => !collapsed)}
                        >
                          {rightCollapsed ? <PanelRightOpenIcon /> : <PanelRightCloseIcon />}
                        </IconButton>
                      </div>
                      {rightCollapsed ? null : <Inspector />}
                    </aside>
                  </div>
                  <DragOverlay dropAnimation={null}>
                    {overlayType && OverlayIcon ? (
                      <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs font-medium shadow-lg">
                        <OverlayIcon className="size-4 text-muted-foreground" aria-hidden />
                        {blockLabel(overlayType)}
                      </div>
                    ) : null}
                  </DragOverlay>
                </DndContext>
              </CanvasLookupsContext.Provider>
            </BuilderDataContext.Provider>
          </BuilderApiContext.Provider>
        </BuilderViewContext.Provider>
      </BuilderActionsContext.Provider>
    </ExtensionsContext.Provider>
  );
}
