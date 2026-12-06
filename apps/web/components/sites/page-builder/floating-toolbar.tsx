"use client";

import { IconButton } from "@systemcraft/design-system/components";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyPlusIcon,
  CornerLeftUpIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  LockIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useContext, type ReactNode, type Ref } from "react";
import type { StyleBreakpoint } from "@systemcraft/shared";
import type { BuilderBlock, BuilderSection } from "../page-builder-blocks";
import { isBlockLocked } from "../page-builder-content";
import { isHiddenAt, setVisibleAt } from "../page-builder-style";
import { cn } from "@/lib/utils";
import { BLOCK_ICONS, useBlockLabel } from "./block-meta";
import { ExtensionsContext, useBuilderActions, useBuilderApi } from "./contexts";

const barClass =
  "absolute -top-9 start-0 z-30 flex items-center gap-0.5 rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-md";

/** Keeps toolbar clicks and presses from selecting, dragging or deselecting the block below. */
const isolate = {
  onPointerDown: (event: React.PointerEvent) => event.stopPropagation(),
  onClick: (event: React.MouseEvent) => event.stopPropagation(),
  onKeyDown: (event: React.KeyboardEvent) => {
    // Let Escape and shortcuts reach the builder, but not Enter/Space to the block.
    if (event.key === "Enter" || event.key === " ") event.stopPropagation();
  },
} as const;

const ROOT = "[data-builder-root]";

/**
 * Removing the focused control's own block or section drops focus to the body.
 * Move focus to the canvas root first (the same place Delete from the keyboard
 * lands), so keyboard users stay inside the builder.
 */
function removeKeepingFocus(event: React.MouseEvent<HTMLElement>, remove: () => void) {
  const root = event.currentTarget.closest<HTMLElement>(ROOT);
  remove();
  root?.focus();
}

/**
 * A move re-renders the toolbar's block or section in its new place. Keep
 * focus on the button that was pressed, so repeated moves work from the
 * keyboard; if it is gone, fall back to the canvas root.
 */
function moveKeepingFocus(event: React.MouseEvent<HTMLElement>, move: () => void) {
  const button = event.currentTarget;
  const root = button.closest<HTMLElement>(ROOT);
  move();
  window.requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (button.isConnected) button.focus();
    else root?.focus();
  });
}

function Chip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="flex max-w-36 items-center gap-1 px-1.5 text-xs font-medium [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}

function Divider() {
  return <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />;
}

/** Floating toolbar for the selected block. Absolutely positioned, so it never shifts layout. */
export function BlockToolbar({
  block,
  sectionId,
  breakpoint,
  setActivatorNodeRef,
  dragAttributes,
  dragListeners,
}: {
  block: BuilderBlock;
  sectionId: string | null;
  breakpoint: StyleBreakpoint;
  setActivatorNodeRef: Ref<HTMLButtonElement>;
  dragAttributes: DraggableAttributes;
  dragListeners: DraggableSyntheticListeners;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const api = useBuilderApi();
  const extensions = useContext(ExtensionsContext);
  const blockLabel = useBlockLabel();
  const name = blockLabel(block.type);
  const locked = isBlockLocked(block);
  const scope = block.type === "spacer" ? "spacer" : "block";
  const hidden = isHiddenAt(block.settings, breakpoint, scope);
  const Icon = BLOCK_ICONS[block.type];
  const extensionToolbar = extensions?.blockToolbar?.(api, block);
  return (
    <div className={barClass} role="toolbar" aria-label={t("builder.toolbar.block", { name })} {...isolate}>
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={locked}
        aria-label={t("builder.moveBlock", { name })}
        title={t("builder.moveBlock", { name })}
        className="grid size-7 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
        {...dragAttributes}
        {...dragListeners}
      >
        {locked ? <LockIcon className="size-3.5" /> : <GripVerticalIcon className="size-4" />}
      </button>
      <Chip icon={<Icon aria-hidden />}>{name}</Chip>
      <Divider />
      <IconButton size="icon-sm" label={t("common.moveUp")} disabled={locked} onClick={(event) => moveKeepingFocus(event, () => actions.moveBlock(block.id, -1))}>
        <ArrowUpIcon className="size-3.5" />
      </IconButton>
      <IconButton size="icon-sm" label={t("common.moveDown")} disabled={locked} onClick={(event) => moveKeepingFocus(event, () => actions.moveBlock(block.id, 1))}>
        <ArrowDownIcon className="size-3.5" />
      </IconButton>
      <IconButton
        size="icon-sm"
        label={t(hidden ? "builder.responsive.showHere" : "builder.responsive.hideHere", {
          device: t(`editor.device.${breakpoint === "base" ? "desktop" : breakpoint}`),
        })}
        onClick={() =>
          actions.setBlockSettings(block.id, setVisibleAt(block.settings, breakpoint, hidden, scope))
        }
      >
        {hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
      </IconButton>
      <IconButton size="icon-sm" label={t("builder.duplicateBlock", { name })} onClick={() => actions.duplicateBlock(block.id)}>
        <CopyPlusIcon className="size-3.5" />
      </IconButton>
      {sectionId ? (
        <IconButton size="icon-sm" label={t("builder.toolbar.selectSection")} onClick={() => actions.selectSection(sectionId)}>
          <CornerLeftUpIcon className="size-3.5" />
        </IconButton>
      ) : null}
      {extensionToolbar ? (
        <>
          <Divider />
          {extensionToolbar}
        </>
      ) : null}
      <Divider />
      <IconButton
        size="icon-sm"
        label={t("builder.deleteBlock", { name })}
        disabled={locked}
        onClick={(event) => removeKeepingFocus(event, () => actions.removeBlock(block.id))}
      >
        <Trash2Icon className="size-3.5" />
      </IconButton>
    </div>
  );
}

/** Toolbar for a section: shown when it is selected or hovered. */
export function SectionToolbar({
  section,
  index,
  count,
  breakpoint,
  visible,
}: {
  section: BuilderSection;
  index: number;
  count: number;
  breakpoint: StyleBreakpoint;
  /** Selected sections keep it shown; otherwise it appears on hover and focus. */
  visible: boolean;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const api = useBuilderApi();
  const extensions = useContext(ExtensionsContext);
  const hidden = isHiddenAt(section.settings, breakpoint, "section");
  return (
    <div
      role="toolbar"
      aria-label={t("builder.toolbar.section", { name: section.name })}
      className={cn(
        barClass,
        "transition-opacity duration-150 ease-out-expo group-focus-within/section:opacity-100 motion-reduce:transition-none pointer-fine:opacity-0 group-hover/section:pointer-fine:opacity-100",
        visible && "pointer-fine:opacity-100",
      )}
      {...isolate}
    >
      <Chip>{section.name}</Chip>
      <Divider />
      <IconButton size="icon-sm" label={t("builder.moveSectionUp")} disabled={index === 0} onClick={(event) => moveKeepingFocus(event, () => actions.moveSection(section.id, -1))}>
        <ArrowUpIcon className="size-3.5" />
      </IconButton>
      <IconButton size="icon-sm" label={t("builder.moveSectionDown")} disabled={index === count - 1} onClick={(event) => moveKeepingFocus(event, () => actions.moveSection(section.id, 1))}>
        <ArrowDownIcon className="size-3.5" />
      </IconButton>
      {section.columns.length < 4 ? (
        <IconButton
          size="icon-sm"
          label={t("builder.addColumn")}
          onClick={() => actions.setColumnCount(section.id, section.columns.length + 1)}
        >
          <PlusIcon className="size-3.5" />
        </IconButton>
      ) : null}
      <IconButton
        size="icon-sm"
        label={t(hidden ? "builder.responsive.showHere" : "builder.responsive.hideHere", {
          device: t(`editor.device.${breakpoint === "base" ? "desktop" : breakpoint}`),
        })}
        onClick={() =>
          actions.setSectionSettings(section.id, setVisibleAt(section.settings ?? {}, breakpoint, hidden, "section"))
        }
      >
        {hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
      </IconButton>
      <IconButton size="icon-sm" label={t("builder.duplicateSection")} onClick={() => actions.duplicateSection(section.id)}>
        <CopyPlusIcon className="size-3.5" />
      </IconButton>
      {extensions?.sectionToolbar ? (
        <>
          <Divider />
          {extensions.sectionToolbar(api, section)}
        </>
      ) : null}
      <Divider />
      <IconButton size="icon-sm" label={t("builder.deleteSection")} onClick={(event) => removeKeepingFocus(event, () => actions.removeSection(section.id))}>
        <Trash2Icon className="size-3.5" />
      </IconButton>
    </div>
  );
}
