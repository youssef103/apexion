"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@systemcraft/design-system/components";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { PAGE_BUILDER_STARTER_SECTIONS, type BlockType } from "../page-builder-blocks";
import type { InsertTarget } from "../page-builder-state";
import { BLOCK_ICONS, PALETTE_GROUPS, useBlockLabel } from "./block-meta";
import {
  BuilderApiContext,
  BuilderDataContext,
  ExtensionsContext,
  useBuilderActions,
} from "./contexts";

/** Block types the workspace can use (forms and timers are feature gated). */
export function useAvailableBlockTypes(): (type: BlockType) => boolean {
  const { features } = useContext(BuilderDataContext);
  return (type) =>
    (type !== "countdown" || features.countdownTimers) && (type !== "form" || features.forms);
}

const itemClass =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground";

/** Popover content for "add a section here". */
export function InsertSectionMenu({ index, close }: { index?: number; close: () => void }) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const api = useContext(BuilderApiContext);
  const extensions = useContext(ExtensionsContext);
  return (
    <div className="flex flex-col gap-2">
      <p className="px-2 pt-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {t("builder.insert.blankSection")}
      </p>
      <div className="grid grid-cols-4 gap-1.5 px-1">
        {([1, 2, 3, 4] as const).map((count) => (
          <button
            key={count}
            type="button"
            aria-label={t(`builder.columnCount.${count}`)}
            title={t(`builder.columnCount.${count}`)}
            onClick={() => {
              actions.addSection(index, count);
              close();
            }}
            className="flex h-9 gap-0.5 rounded-md border bg-background p-1.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {Array.from({ length: count }, (_, column) => (
              <span key={column} className="h-full flex-1 rounded-sm bg-muted-foreground/30" />
            ))}
          </button>
        ))}
      </div>
      <p className="px-2 pt-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {t("builder.starterSections")}
      </p>
      <div className="flex flex-col">
        {PAGE_BUILDER_STARTER_SECTIONS.map((template) => (
          <button
            key={template.id}
            type="button"
            className={itemClass}
            onClick={() => {
              actions.addStarterSection(template, index);
              close();
            }}
          >
            {t(`builder.starterSection.${template.id}.name`)}
          </button>
        ))}
      </div>
      {api && extensions?.insertMenu ? extensions.insertMenu(api, index ?? Number.MAX_SAFE_INTEGER, close) : null}
    </div>
  );
}

/** Popover content for "add an element to this column". */
export function AddBlockMenu({ target, close }: { target: InsertTarget; close: () => void }) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const blockLabel = useBlockLabel();
  const available = useAvailableBlockTypes();
  return (
    <div className="flex flex-col gap-1.5">
      {PALETTE_GROUPS.map((group) => {
        const types = group.types.filter(available);
        if (types.length === 0) return null;
        return (
          <div key={group.id}>
            <p className="px-2 pt-1 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t(`builder.palette.group.${group.id}`)}
            </p>
            <div className="grid grid-cols-2 gap-0.5">
              {types.map((type) => {
                const Icon = BLOCK_ICONS[type];
                return (
                  <button
                    key={type}
                    type="button"
                    className={itemClass}
                    onClick={() => {
                      actions.addBlock(type, target);
                      close();
                    }}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{blockLabel(type)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A popover trigger button plus its content, closing itself after a choice. */
export function InsertPopover({
  trigger,
  label,
  className,
  children,
  align = "center",
}: {
  trigger: ReactNode;
  label: string;
  className?: string;
  children: (close: () => void) => ReactNode;
  align?: "start" | "center" | "end";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        title={label}
        onClick={(event) => event.stopPropagation()}
        className={className}
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent align={align} className="max-h-96 w-64 overflow-y-auto p-1.5">
        {/* The popup is portaled but React events still bubble to the canvas, which would reselect. */}
        <div className="contents" onClick={(event) => event.stopPropagation()}>
          {children(() => setOpen(false))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The "+" that appears between sections. Zero height so it never shifts layout. */
export function SectionInsertPoint({ index }: { index: number }) {
  const t = useTranslations("sites");
  return (
    <div className="relative z-20 h-0" data-insert-point={index}>
      <div className="group/insert absolute inset-x-0 -top-3 flex h-6 items-center justify-center">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-3 top-1/2 h-px bg-primary/60 opacity-0 transition-opacity duration-150 group-focus-within/insert:opacity-100 group-hover/insert:opacity-100 motion-reduce:transition-none"
        />
        <InsertPopover
          label={t("builder.insert.addSectionHere")}
          trigger={<PlusIcon className="size-3.5" aria-hidden />}
          className={cn(
            "relative grid size-6 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm outline-none transition-opacity duration-150 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none pointer-fine:opacity-0 group-hover/insert:opacity-100",
          )}
        >
          {(close) => <InsertSectionMenu index={index} close={close} />}
        </InsertPopover>
      </div>
    </div>
  );
}
