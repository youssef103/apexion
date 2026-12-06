"use client";

import { useDraggable } from "@dnd-kit/core";
import {
  Button,
  Input,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  CheckIcon,
  ChevronDownIcon,
  GripVerticalIcon,
  LayoutTemplateIcon,
  LockIcon,
  PanelTopIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import {
  PAGE_BUILDER_STARTER_BLOCKS,
  PAGE_BUILDER_STARTER_SECTIONS,
  type BlockType,
} from "../page-builder-blocks";
import { BLOCK_ICONS, PALETTE_GROUPS, useBlockLabel } from "./block-meta";
import { BuilderDataContext, useBuilderActions, useBuilderView } from "./contexts";
import { LayoutThumb } from "./palette-glyphs";
import { describePlacement, visibleRecent, type PaletteItemRef } from "./palette-state";
import { usePaletteState } from "./use-palette-state";

export const PALETTE_DRAG_PREFIX = "palette:";

/** One thing the Add tab can insert. */
type Entry = {
  key: string;
  ref: PaletteItemRef;
  label: string;
  /** Block types per column, for thumbnails. */
  columns: BlockType[][];
  /** Why the entry cannot be used right now, or null. */
  reason: string | null;
};

const STARTER_BLOCK_BY_ID = new Map(PAGE_BUILDER_STARTER_BLOCKS.map((template) => [template.id, template]));
const SECTION_BY_ID = new Map(PAGE_BUILDER_STARTER_SECTIONS.map((template) => [template.id, template]));

const tileBase =
  "group/tile relative min-w-0 rounded-lg text-start text-xs font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100";
const flashClass = "bg-primary/10 ring-1 ring-primary/40 ring-inset";
const disabledClass = "cursor-not-allowed text-muted-foreground hover:bg-transparent active:scale-100";

/** Trailing marker: a check after adding, a lock when unavailable. */
function Trailing({ flashed, locked }: { flashed: boolean; locked: boolean }) {
  if (flashed) return <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden />;
  if (locked) return <LockIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />;
  return null;
}

/** Wraps a locked tile in a tooltip that says why; other tiles are returned untouched. */
function WithReason({ reason, children }: { reason: string | null; children: ReactNode }) {
  if (!reason) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children as ReactElement} />
      <TooltipContent side="bottom">{reason}</TooltipContent>
    </Tooltip>
  );
}

type TileProps = {
  entry: Entry;
  flashed: boolean;
  onAdd: (entry: Entry) => void;
};

/** An element: icon, name, click to add or drag to place. */
const BlockTile = memo(function BlockTile({ entry, flashed, onAdd }: TileProps) {
  const t = useTranslations("sites");
  const type = entry.ref.id as BlockType;
  const Icon = BLOCK_ICONS[type];
  const locked = entry.reason !== null;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${PALETTE_DRAG_PREFIX}${type}`,
    data: { type },
    disabled: locked,
  });
  return (
    <WithReason reason={entry.reason}>
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...(locked ? {} : listeners)}
        aria-roledescription={locked ? undefined : t("builder.palette.draggable")}
        aria-disabled={locked || undefined}
        onClick={() => onAdd(entry)}
        className={cn(
          tileBase,
          "flex items-center gap-1.5 p-1.5",
          locked ? disabledClass : "cursor-grab touch-none active:cursor-grabbing",
          isDragging && "opacity-50",
          flashed && flashClass,
        )}
      >
        <span
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground transition-colors group-hover/tile:text-foreground motion-reduce:transition-none",
            flashed && "bg-primary/15 text-primary",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        <Trailing flashed={flashed} locked={locked} />
        {locked || flashed ? null : (
          <GripVerticalIcon
            className="pointer-events-none absolute end-1 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground opacity-0 transition-opacity group-focus-visible/tile:opacity-70 group-hover/tile:opacity-70 motion-reduce:transition-none pointer-coarse:hidden"
            aria-hidden
          />
        )}
        {locked ? <span className="sr-only">{entry.reason}</span> : null}
      </button>
    </WithReason>
  );
});

/** A section or starter composition: a small thumbnail above its name. */
const ThumbTile = memo(function ThumbTile({ entry, flashed, onAdd }: TileProps) {
  const locked = entry.reason !== null;
  return (
    <WithReason reason={entry.reason}>
      <button
        type="button"
        aria-disabled={locked || undefined}
        onClick={() => onAdd(entry)}
        className={cn(
          tileBase,
          "flex flex-col gap-1.5 p-1.5",
          locked && disabledClass,
          locked && "[&_[aria-hidden]]:opacity-60",
          flashed && flashClass,
        )}
      >
        <LayoutThumb columns={entry.columns} />
        <span className="flex items-center gap-1 px-0.5">
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          <Trailing flashed={flashed} locked={locked} />
        </span>
        {locked ? <span className="sr-only">{entry.reason}</span> : null}
      </button>
    </WithReason>
  );
});

/** A compact "recently used" chip. Click only. */
function RecentChip({ entry, onAdd }: { entry: Entry; onAdd: (entry: Entry) => void }) {
  const Icon =
    entry.ref.kind === "block"
      ? BLOCK_ICONS[entry.ref.id as BlockType]
      : entry.ref.kind === "section"
        ? PanelTopIcon
        : LayoutTemplateIcon;
  return (
    <button
      type="button"
      onClick={() => onAdd(entry)}
      className="flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-background ps-2 pe-2.5 text-xs font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="truncate">{entry.label}</span>
    </button>
  );
}

const titleClass = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

/** A group: a heading (a toggle outside of search) and its grid. */
function Group({
  id,
  title,
  count,
  open,
  locked,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  count: number;
  open: boolean;
  /** True while searching: matches are always shown, so there is nothing to fold. */
  locked: boolean;
  onToggle: (id: string) => void;
  children: ReactNode;
}) {
  const panelId = `palette-group-${id}`;
  return (
    <section className="border-t pt-1.5 first:border-t-0 first:pt-0">
      <h3 className="m-0">
        {locked ? (
          <span className={cn(titleClass, "flex items-center gap-1.5 px-1.5 py-1")}>
            {title}
            <span className="font-normal tabular-nums">{count}</span>
          </span>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => onToggle(id)}
            className={cn(
              titleClass,
              "flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-start outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
            )}
          >
            <ChevronDownIcon
              className={cn("size-3.5 shrink-0 transition-transform motion-reduce:transition-none", !open && "-rotate-90 rtl:rotate-90")}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate">{title}</span>
            <span className="font-normal tabular-nums">{count}</span>
          </button>
        )}
      </h3>
      <div id={panelId} hidden={!open} className="mt-1">
        {open ? children : null}
      </div>
    </section>
  );
}

/** Says where the next click will insert; the only part that follows the selection. */
function AddTarget() {
  const t = useTranslations("sites");
  const { active, selection } = useBuilderView();
  const placement = describePlacement(active, selection, "block");
  return (
    <span className="truncate">
      {placement.kind === "inSection"
        ? t("builder.palette.target.inSection", { section: placement.sectionName })
        : t("builder.palette.target.toPage")}
    </span>
  );
}

type Status = { tone: "added" | "blocked"; text: string };

/** The Add tab: search, recently used, sections and elements (click or drag onto the canvas). */
export function ElementsPalette() {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const blockLabel = useBlockLabel();
  const { features } = useContext(BuilderDataContext);
  const { state, toggleGroup, remember } = usePaletteState();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const needle = query.trim().toLowerCase();

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const formReason = features.forms ? null : t("builder.palette.unavailable.form");
  const countdownReason = features.countdownTimers ? null : t("builder.palette.unavailable.countdown");

  /** Everything the tab can insert, built once per language and feature set. */
  const catalog = useMemo(() => {
    const reasonFor = (types: readonly BlockType[]): string | null => {
      if (types.includes("form") && formReason) return formReason;
      if (types.includes("countdown") && countdownReason) return countdownReason;
      return null;
    };
    const starterTypes = (id: string): BlockType[] =>
      (STARTER_BLOCK_BY_ID.get(id)?.blocks ?? []).map((block) => block.type);
    const sections: Entry[] = PAGE_BUILDER_STARTER_SECTIONS.map((template) => {
      const columns = template.columns.map((column) => column.flatMap(starterTypes));
      return {
        key: `section:${template.id}`,
        ref: { kind: "section", id: template.id },
        label: t(`builder.starterSection.${template.id}.name`),
        columns,
        reason: reasonFor(columns.flat()),
      };
    });
    const groups = PALETTE_GROUPS.map((group) => ({
      id: group.id as string,
      entries: group.types.map<Entry>((type) => ({
        key: `block:${type}`,
        ref: { kind: "block", id: type },
        label: blockLabel(type),
        columns: [[type]],
        reason: reasonFor([type]),
      })),
    }));
    const starters: Entry[] = PAGE_BUILDER_STARTER_BLOCKS.filter((template) => template.quickAdd !== false).map(
      (template) => ({
        key: `starter:${template.id}`,
        ref: { kind: "starter", id: template.id },
        label: t(`builder.starterBlock.${template.id}.name`),
        columns: [starterTypes(template.id)],
        reason: reasonFor(starterTypes(template.id)),
      }),
    );
    const byKey = new Map<string, Entry>();
    for (const entry of [...sections, ...starters, ...groups.flatMap((group) => group.entries)]) {
      byKey.set(entry.key, entry);
    }
    return {
      byKey,
      groups: [
        { id: "sections", entries: sections },
        ...groups,
        { id: "starter", entries: starters },
      ],
    };
  }, [t, blockLabel, formReason, countdownReason]);

  const visibleGroups = useMemo(
    () =>
      catalog.groups
        .map((group) => ({
          ...group,
          entries: needle
            ? group.entries.filter((entry) => entry.label.toLowerCase().includes(needle))
            : group.entries,
        }))
        .filter((group) => group.entries.length > 0),
    [catalog, needle],
  );
  const resultCount = visibleGroups.reduce((total, group) => total + group.entries.length, 0);

  const recent = useMemo(
    () =>
      visibleRecent(state.recent, (ref) => {
        const entry = catalog.byKey.get(`${ref.kind}:${ref.id}`);
        return entry !== undefined && entry.reason === null;
      }).map((ref) => catalog.byKey.get(`${ref.kind}:${ref.id}`)!),
    [state.recent, catalog],
  );

  const announce = useCallback((next: Status, key: string | null) => {
    if (timer.current) clearTimeout(timer.current);
    setStatus(next);
    setFlashKey(key);
    timer.current = setTimeout(() => {
      setStatus(null);
      setFlashKey(null);
    }, 3200);
  }, []);

  const add = useCallback(
    (entry: Entry) => {
      if (entry.reason) {
        announce({ tone: "blocked", text: entry.reason }, null);
        return;
      }
      const page = actions.getPage();
      const selection = actions.getSelection();
      const item = entry.label;
      let text: string;
      if (entry.ref.kind === "section") {
        const template = SECTION_BY_ID.get(entry.ref.id);
        if (!template) return;
        const placement = describePlacement(page, selection, "section");
        if (placement.kind === "afterSection") {
          actions.addStarterSection(template, placement.sectionIndex + 1);
          text = t("builder.palette.added.afterSection", { item, section: placement.sectionName });
        } else {
          actions.addStarterSection(template);
          text = t("builder.palette.added.atEnd", { item });
        }
      } else {
        if (entry.ref.kind === "block") {
          actions.addBlock(entry.ref.id as BlockType);
        } else {
          const template = STARTER_BLOCK_BY_ID.get(entry.ref.id);
          if (!template) return;
          actions.addStarterBlocks(template);
        }
        const placement = describePlacement(page, selection, "block");
        text =
          placement.kind === "inSection"
            ? t("builder.palette.added.inSection", { item, section: placement.sectionName })
            : t("builder.palette.added.toPage", { item });
      }
      remember(entry.ref);
      announce({ tone: "added", text }, entry.key);
    },
    [actions, announce, remember, t],
  );

  const renderTile = (entry: Entry, thumb: boolean) =>
    thumb ? (
      <ThumbTile key={entry.key} entry={entry} flashed={flashKey === entry.key} onAdd={add} />
    ) : (
      <BlockTile key={entry.key} entry={entry} flashed={flashKey === entry.key} onAdd={add} />
    );

  const announcement = status?.text ?? (needle ? t("builder.palette.results", { count: resultCount }) : "");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 p-3 pb-2">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("builder.palette.search")}
            placeholder={t("builder.palette.search")}
            className="h-8 ps-8 pe-8 text-xs [&::-webkit-search-cancel-button]:appearance-none"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.stopPropagation();
                setQuery("");
              }
            }}
          />
          {query ? (
            <button
              type="button"
              aria-label={t("builder.palette.clearSearch")}
              onClick={() => setQuery("")}
              className="absolute end-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <XIcon className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3">
        {!needle && recent.length > 0 ? (
          <section aria-label={t("builder.palette.recent")} className="pb-1">
            <h3 className={cn(titleClass, "px-1.5 py-1")}>{t("builder.palette.recent")}</h3>
            <div className="flex flex-wrap gap-1.5 px-0.5 pt-0.5">
              {recent.map((entry) => (
                <RecentChip key={entry.key} entry={entry} onAdd={add} />
              ))}
            </div>
          </section>
        ) : null}
        {visibleGroups.map((group) => {
          const thumb = group.id === "sections" || group.id === "starter";
          return (
            <Group
              key={group.id}
              id={group.id}
              title={t(`builder.palette.group.${group.id}`)}
              count={group.entries.length}
              open={Boolean(needle) || !state.collapsed.includes(group.id)}
              locked={Boolean(needle)}
              onToggle={toggleGroup}
            >
              <div className="grid grid-cols-2 gap-1">{group.entries.map((entry) => renderTile(entry, thumb))}</div>
            </Group>
          );
        })}
        {resultCount === 0 ? (
          <div className="flex flex-col items-center gap-2 px-2 py-8 text-center">
            <SearchIcon className="size-5 text-muted-foreground" aria-hidden />
            <p className="text-xs text-muted-foreground">{t("builder.palette.noMatchesFor", { query: query.trim() })}</p>
            <Button size="sm" variant="outline" onClick={() => setQuery("")}>
              {t("builder.palette.clearSearch")}
            </Button>
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col gap-0.5 border-t px-3 py-2 text-[11px] text-muted-foreground">
        {status ? (
          <span
            className={cn(
              "flex items-center gap-1.5 font-medium",
              status.tone === "added" ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {status.tone === "added" ? <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden /> : <LockIcon className="size-3 shrink-0" aria-hidden />}
            <span className="min-w-0 truncate">{status.text}</span>
          </span>
        ) : (
          <AddTarget />
        )}
        <span className="text-pretty">{t("builder.palette.hint")}</span>
      </div>
    </div>
  );
}
