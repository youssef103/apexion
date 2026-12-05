"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Field,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CopyIcon,
  GripVerticalIcon,
  PlusIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  nextAvailableSiteSlug,
  type SiteDocument,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  PAGE_BUILDER_BLOCK_TYPES,
  PAGE_BUILDER_STARTER_BLOCKS,
  PAGE_BUILDER_STARTER_SECTIONS,
  blocksToSections,
  clearStepReferences,
  clonePageWithNewIds,
  countBlocks,
  createStarterBlocks,
  createStarterSection,
  findBlockLocation,
  isSectionMode,
  moveBlockInSections,
  normalizeSections,
  removeBlockFromPage,
  removeColumnFromSection,
  removeSectionFromPage,
  setColumnCount,
  setStepLink,
  updateBlockInPage,
  type BlockLocation,
  type BuilderBlock,
  type BuilderPage,
  type BuilderSection,
  type StarterBlockTemplate,
  type StarterSectionTemplate,
} from "./page-builder-blocks";

const newId = () => crypto.randomUUID();

type BuilderDocument = Extract<SiteDocument, { kind: "funnels" | "websites" }>;
type Block = BuilderBlock;
type StyleKey = "color" | "background" | "align" | "fontSize" | "padding";
type Selection =
  | { pageId: string; kind: "block"; id: string }
  | { pageId: string; kind: "section"; id: string }
  | { pageId: string; kind: "column"; sectionId: string; id: string };

function safeUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("https://")) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

function SortableBlock({
  block,
  selected,
  onSelect,
  onDelete,
  render,
}: {
  block: Block;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  render: (block: Block) => React.ReactNode;
}) {
  const t = useTranslations("sites");
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });
  const style = block.settings;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        transition,
        opacity: isDragging ? 0.5 : 1,
        color: style["color"],
        background: style["background"],
        textAlign: style["align"] as React.CSSProperties["textAlign"],
        fontSize: style["fontSize"],
        padding: style["padding"],
      }}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      className={cn(
        "group relative my-2 cursor-pointer rounded border p-2 motion-reduce:transition-none!",
        selected
          ? "border-primary"
          : "border-transparent hover:border-primary/40",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={t("builder.moveBlock", {
          name: t(`builder.block.${block.type}`),
        })}
        className="absolute start-0 top-1 grid size-6 cursor-grab touch-none place-items-center rounded bg-background text-muted-foreground transition-opacity duration-150 ease-out-expo group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing motion-reduce:transition-none pointer-fine:opacity-0"
        {...attributes}
        {...listeners}
      >
        <GripVerticalIcon className="size-4" />
      </button>
      <div className="pointer-coarse:pt-10">{render(block)}</div>
      <IconButton
        size="icon-sm"
        label={t("builder.deleteBlock", {
          name: t(`builder.block.${block.type}`),
        })}
        className="absolute end-1 top-1 transition-opacity duration-150 ease-out-expo group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none pointer-fine:opacity-0"
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <Trash2Icon className="size-3" />
      </IconButton>
    </div>
  );
}

function ColumnDropArea({
  columnId,
  disabled,
  selected,
  onSelect,
  children,
}: {
  columnId: string;
  disabled?: boolean;
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `col:${columnId}`,
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      onClick={onSelect}
      className={cn(
        "min-h-24 rounded-lg border border-dashed p-2 transition-colors motion-reduce:transition-none",
        selected
          ? "border-primary"
          : isOver
            ? "border-primary/60 bg-primary/5"
            : "border-zinc-200",
      )}
    >
      {children}
    </div>
  );
}

export function PageBuilder({
  document,
  onChange,
  device,
  zoom,
  activePageId,
  setActivePageId,
}: {
  document: BuilderDocument;
  onChange: (next: SiteDocument) => void;
  device: "desktop" | "tablet" | "phone";
  zoom: number;
  activePageId: string | null;
  setActivePageId: (id: string | null) => void;
}) {
  const t = useTranslations("sites");
  const translate = (key: string) => t(key);
  const blockLabel = (type: Block["type"]) => t(`builder.block.${type}`);
  const sectionName = (number: number) =>
    t("builder.sectionDefaultName", { number });
  const columnCountLabel = (count: number) =>
    t(`builder.columnCount.${count}`);
  const pages = (document.kind === "funnels"
    ? document.steps
    : document.pages) as BuilderPage[];
  const setPages = (next: BuilderPage[]) =>
    onChange(
      document.kind === "funnels"
        ? { ...document, steps: next }
        : { ...document, pages: next },
    );
  const active =
    pages.find((page) => page.id === activePageId) ?? pages[0] ?? null;
  const widths = { desktop: "100%", tablet: "768px", phone: "390px" } as const;
  const fieldId = useId();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [targetColumnId, setTargetColumnId] = useState<string | null>(null);
  const [layerSearch, setLayerSearch] = useState("");
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);

  const sections =
    active && isSectionMode(active)
      ? normalizeSections(active.sections, sectionName(1))
      : null;
  const allColumns =
    sections?.flatMap((section, sectionIndex) =>
      section.columns.map((column, columnIndex) => ({
        sectionId: section.id,
        columnId: column.id,
        sectionIndex,
        columnIndex,
        label: t("builder.columnNumber", { number: columnIndex + 1 }),
      })),
    ) ?? [];
  const targetColumn =
    allColumns.find((column) => column.columnId === targetColumnId) ??
    allColumns.find((column) => column.columnId === selectionColumnId()) ??
    allColumns[0] ??
    null;

  function selectionColumnId() {
    return selection?.pageId === active?.id && selection.kind === "column"
      ? selection.id
      : null;
  }

  const currentSelection =
    selection?.pageId === active?.id ? selection : null;
  const selectedBlockId =
    currentSelection?.kind === "block" ? currentSelection.id : null;
  const selectedSectionId =
    currentSelection?.kind === "section"
      ? currentSelection.id
      : currentSelection?.kind === "column"
        ? currentSelection.sectionId
        : null;
  const selectedColumnId =
    currentSelection?.kind === "column" ? currentSelection.id : null;
  const blockFor = (id: string | null) => {
    if (!active || !id) return null;
    const location = findBlockLocation(active, id);
    return location ? (location.blocks[location.index] ?? null) : null;
  };
  const selectedBlock = blockFor(selectedBlockId);
  const selectedLocation = selectedBlock
    ? findBlockLocation(active!, selectedBlock.id)
    : null;
  const selectedSection =
    sections?.find((section) => section.id === selectedSectionId) ?? null;
  const selectedSectionIndex = selectedSection
    ? (sections?.indexOf(selectedSection) ?? -1)
    : -1;
  const selectedColumn =
    selectedSection?.columns.find((column) => column.id === selectedColumnId) ??
    null;
  const selectedColumnIndex = selectedSection?.columns.indexOf(selectedColumn!) ?? -1;
  const blockCount = active ? countBlocks(active) : 0;

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const timers = useQuery({
    ...orpc.marketing.countdownTimers.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: features.countdownTimers,
  });
  const boards = useQuery({
    ...orpc.marketing.brandBoards.list.queryOptions({
      input: { page: 1, pageSize: 100 },
    }),
    enabled: features.brandBoards,
  });
  const { data: formList } = useQuery({
    ...orpc.sites.list.queryOptions({
      input: {
        kind: "forms",
        folderId: null,
        view: "list",
        search: "",
        sort: "name",
        direction: "asc",
        page: 1,
        pageSize: 100,
      },
    }),
    enabled: features.forms && selectedBlock?.type === "form",
  });

  function updatePage(update: (page: BuilderPage) => BuilderPage) {
    if (!active) return;
    setPages(pages.map((page) => (page.id === active.id ? update(page) : page)));
  }

  function selectBlock(id: string) {
    if (active) setSelection({ pageId: active.id, kind: "block", id });
  }

  function selectSection(id: string) {
    if (active) setSelection({ pageId: active.id, kind: "section", id });
  }

  function selectColumn(sectionId: string, id: string) {
    if (active)
      setSelection({ pageId: active.id, kind: "column", sectionId, id });
  }

  function clearSelection() {
    setSelection(null);
  }

  function nextPage() {
    const page: BuilderPage = {
      id: newId(),
      name: t("builder.pageNumber", { number: pages.length + 1 }),
      slug: nextAvailableSiteSlug(`page-${pages.length + 1}`, pages),
      blocks: [],
      seo: { title: "", description: "" },
    };
    setPages([...pages, page]);
    setActivePageId(page.id);
    clearSelection();
  }

  function makeBlock(type: Block["type"]): Block {
    const content =
      type === "heading"
        ? t("builder.starterBlock.headline.content.0")
        : type === "text"
          ? t("builder.starterBlock.headline.content.1")
          : type === "button"
            ? t("builder.starterBlock.callToAction.content.2")
            : type === "popup"
              ? t("builder.popupDefault")
            : "";
    return { id: newId(), type, content, settings: {} };
  }

  function appendBlocks(blocks: Block[]) {
    if (!active || blocks.length === 0) return;
    updatePage((page) => {
      if (!isSectionMode(page)) {
        return { ...page, blocks: [...page.blocks, ...blocks] };
      }
      const section =
        page.sections!.find((candidate) =>
          candidate.columns.some((column) => column.id === targetColumn?.columnId),
        ) ?? page.sections![0]!;
      const column =
        section.columns.find((candidate) => candidate.id === targetColumn?.columnId) ??
        section.columns[0]!;
      return {
        ...page,
        sections: page.sections!.map((candidate) =>
          candidate.id !== section.id
            ? candidate
            : {
                ...candidate,
                columns: candidate.columns.map((item) =>
                  item.id !== column.id
                    ? item
                    : { ...item, blocks: [...item.blocks, ...blocks] },
                ),
              },
        ),
      };
    });
    selectBlock(blocks[blocks.length - 1]!.id);
  }

  function addBlock(type: Block["type"]) {
    appendBlocks([makeBlock(type)]);
  }

  function addStarterBlocks(template: StarterBlockTemplate) {
    appendBlocks(createStarterBlocks(template, translate));
  }

  function baseSections(page: BuilderPage): BuilderSection[] {
    return isSectionMode(page)
      ? normalizeSections(page.sections, sectionName(1))
      : blocksToSections(page.blocks, sectionName(1));
  }

  function convertToSections() {
    updatePage((page) => ({
      ...page,
      sections: blocksToSections(page.blocks, sectionName(1)),
    }));
    clearSelection();
  }

  function addSection() {
    const section: BuilderSection = {
      id: newId(),
      name: sectionName((sections?.length ?? 0) + 1),
      columns: [{ id: newId(), blocks: [] }],
    };
    updatePage((page) => ({ ...page, sections: [...baseSections(page), section] }));
    selectSection(section.id);
  }

  function addStarterSection(template: StarterSectionTemplate) {
    const section = createStarterSection(
      template,
      translate,
      t(`builder.starterSection.${template.id}.name`),
    );
    updatePage((page) => ({ ...page, sections: [...baseSections(page), section] }));
    selectSection(section.id);
  }

  function renameSection(id: string, name: string) {
    updatePage((page) => ({
      ...page,
      sections: normalizeSections(page.sections, sectionName(1)).map((section) =>
        section.id === id ? { ...section, name } : section,
      ),
    }));
  }

  function moveSection(index: number, direction: number) {
    const target = index + direction;
    const current = sections;
    if (!current || target < 0 || target >= current.length) return;
    updatePage((page) => ({
      ...page,
      sections: arrayMove(normalizeSections(page.sections, sectionName(1)), index, target),
    }));
  }

  function deleteSection(id: string) {
    updatePage((page) => removeSectionFromPage(page, id));
    if (
      currentSelection?.kind === "section" && currentSelection.id === id ||
      currentSelection?.kind === "column" && currentSelection.sectionId === id
    )
      clearSelection();
  }

  function setSections(next: BuilderSection[]) {
    updatePage((page) => ({ ...page, sections: normalizeSections(next, sectionName(1)) }));
  }

  function changeColumnCount(section: BuilderSection, count: number) {
    const updated = setColumnCount(section, count);
    setSections(sections!.map((item) => (item.id === section.id ? updated : item)));
  }

  function moveColumn(section: BuilderSection, index: number, direction: number) {
    const target = index + direction;
    if (target < 0 || target >= section.columns.length) return;
    setSections(
      sections!.map((item) =>
        item.id === section.id
          ? { ...item, columns: arrayMove(item.columns, index, target) }
          : item,
      ),
    );
  }

  function deleteColumn(section: BuilderSection, columnId: string) {
    const updated = removeColumnFromSection(section, columnId);
    setSections(sections!.map((item) => (item.id === section.id ? updated : item)));
    if (currentSelection?.kind === "column" && currentSelection.id === columnId)
      clearSelection();
  }

  function removeBlock(id: string) {
    updatePage((page) => removeBlockFromPage(page, id));
    if (currentSelection?.kind === "block" && currentSelection.id === id)
      clearSelection();
  }

  function moveBlockAt(location: BlockLocation | null, direction: number) {
    if (!location || !active) return;
    const target = location.index + direction;
    if (target < 0 || target >= location.blocks.length) return;
    if (location.sectionId && location.columnId) {
      updatePage((page) => ({
        ...page,
        sections: moveBlockInSections(
          normalizeSections(page.sections, sectionName(1)),
          location.blocks[location.index]!.id,
          {
            sectionId: location.sectionId!,
            columnId: location.columnId!,
            index: target,
          },
        ),
      }));
    } else {
      updatePage((page) => ({
        ...page,
        blocks: arrayMove(page.blocks, location.index, target),
      }));
    }
  }

  function moveSelectedBlockToColumn(columnId: string) {
    const column = allColumns.find((candidate) => candidate.columnId === columnId);
    if (!column || !selectedBlock) return;
    updatePage((page) => ({
      ...page,
      sections: moveBlockInSections(
        normalizeSections(page.sections, sectionName(1)),
        selectedBlock.id,
        { sectionId: column.sectionId, columnId: column.columnId, index: -1 },
      ),
    }));
    setTargetColumnId(columnId);
  }

  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    if (!active || !over) return;
    const draggedId = String(dragged.id);
    const overId = String(over.id);
    if (draggedId === overId) return;
    if (!isSectionMode(active)) {
      const from = active.blocks.findIndex((block) => block.id === draggedId);
      const to = active.blocks.findIndex((block) => block.id === overId);
      if (from >= 0 && to >= 0 && from !== to)
        updatePage((page) => ({ ...page, blocks: arrayMove(page.blocks, from, to) }));
      return;
    }
    const overLocation = overId.startsWith("col:")
      ? (() => {
          const columnId = overId.slice("col:".length);
          const column = allColumns.find((item) => item.columnId === columnId);
          return column
            ? { sectionId: column.sectionId, columnId, index: -1 }
            : null;
        })()
      : findBlockLocation(active, overId);
    if (!overLocation?.sectionId || !overLocation.columnId) return;
    updatePage((page) => ({
      ...page,
      sections: moveBlockInSections(
        normalizeSections(page.sections, sectionName(1)),
        draggedId,
        {
          sectionId: overLocation.sectionId!,
          columnId: overLocation.columnId!,
          index: overLocation.index,
        },
      ),
    }));
  }

  function updateBlock(patch: Partial<Block>) {
    if (!active || !selectedBlock) return;
    updatePage((page) => updateBlockInPage(page, selectedBlock.id, patch));
  }

  function updateStyle(key: StyleKey, value: string) {
    if (!selectedBlock) return;
    updateBlock({ settings: { ...selectedBlock.settings, [key]: value } });
  }

  function deletePage() {
    if (!active || pages.length <= 1) return;
    const removedId = active.id;
    setPages(
      pages
        .filter((page) => page.id !== removedId)
        .map((page) => clearStepReferences(page, removedId)),
    );
    setActivePageId(null);
    clearSelection();
  }

  function clonePage() {
    if (!active) return;
    const copy = clonePageWithNewIds(active);
    copy.name = t("builder.pageCopy", { name: active.name });
    copy.slug = nextAvailableSiteSlug(`${active.slug}-copy`, pages);
    setPages([...pages, copy]);
    setActivePageId(copy.id);
    clearSelection();
  }

  function renderBlock(block: Block) {
    switch (block.type) {
      case "heading":
        return <h2 className="text-xl font-semibold">{block.content}</h2>;
      case "text":
        return <p className="text-sm whitespace-pre-wrap">{block.content}</p>;
      case "button": {
        const match = /^(https?:\/\/\S+)\s+(.*)$/.exec(block.content);
        const stepId = block.settings["stepId"];
        const label = match?.[2] ?? (block.content || t("builder.block.button"));
        const step = stepId ? pages.find((page) => page.id === stepId) : null;
        return (
          <div className="flex flex-col items-start gap-1">
            <a
              href={stepId ? "#" : (match?.[1] ?? "#")}
              onClick={(event) => event.preventDefault()}
              className="inline-block rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"
              style={{
                color: block.settings["color"] || undefined,
                background: block.settings["background"] || undefined,
              }}
            >
              {label}
            </a>
            {stepId ? (
              <span className="text-xs text-muted-foreground">
                {t("builder.linkedStep", {
                  name: step?.name ?? t("builder.missingStep"),
                })}
              </span>
            ) : null}
          </div>
        );
      }
      case "image": {
        const url = safeUrl(block.settings["url"]);
        return url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={block.content || t("builder.imageFallback")}
            loading="lazy"
            decoding="async"
            className="max-w-full"
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("builder.imageHint")}
          </p>
        );
      }
      case "video": {
        const url = safeUrl(block.settings["url"]);
        return url ? (
          <video src={url} controls className="max-w-full" />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("builder.videoHint")}
          </p>
        );
      }
      case "form":
        return (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            {block.content || blockLabel(block.type)}
          </div>
        );
      case "divider":
        return <hr />;
      case "countdown":
        return (
          <p className="text-sm text-muted-foreground">
            {timers.data?.items.find(
              (timer) => timer.id === block.settings["timerId"],
            )?.name ?? t("builder.countdownFallback")}
          </p>
        );
      case "popup":
        return (
          <div className="rounded-lg border border-dashed border-primary/50 bg-primary/5 p-4 text-center text-sm">
            <strong>{block.content || t("builder.popupDefault")}</strong>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("builder.popupHint")}
            </p>
          </div>
        );
      default:
        return (
          <p className="text-sm">{block.content || blockLabel(block.type)}</p>
        );
    }
  }

  function renderSortable(block: Block) {
    return (
      <SortableBlock
        key={block.id}
        block={block}
        selected={block.id === selectedBlockId}
        onSelect={() => selectBlock(block.id)}
        onDelete={() => removeBlock(block.id)}
        render={renderBlock}
      />
    );
  }

  const query = layerSearch.trim().toLowerCase();
  const matches = (block: Block) =>
    blockLabel(block.type).toLowerCase().includes(query) ||
    block.content.toLowerCase().includes(query);
  const visibleSections = sections?.map((section) => {
    const all = !query || section.name.toLowerCase().includes(query);
    return {
      ...section,
      columns: section.columns
        .map((column) => ({
          ...column,
          blocks: all ? column.blocks : column.blocks.filter(matches),
        }))
        .filter((column) => all || column.blocks.length > 0),
    };
  });

  function blockLayer(block: Block, depth: number) {
    const location = findBlockLocation(active!, block.id);
    return (
      <div
        key={block.id}
        className={cn("flex items-center gap-1 rounded px-1", depth > 0 && "ps-4")}
      >
        <button
          type="button"
          aria-pressed={block.id === selectedBlockId}
          onClick={() => selectBlock(block.id)}
          className={cn(
            "min-w-0 flex-1 truncate py-1 text-left text-xs hover:underline",
            block.id === selectedBlockId && "font-medium",
          )}
        >
          {blockLabel(block.type)}
        </button>
        <IconButton
          size="icon-sm"
          label={t("common.moveUp")}
          disabled={!location || location.index <= 0}
          onClick={() => moveBlockAt(location, -1)}
        >
          <ArrowUpIcon className="size-3" />
        </IconButton>
        <IconButton
          size="icon-sm"
          label={t("common.moveDown")}
          disabled={!location || location.index >= location.blocks.length - 1}
          onClick={() => moveBlockAt(location, 1)}
        >
          <ArrowDownIcon className="size-3" />
        </IconButton>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_280px]",
        !leftPanelOpen && "lg:grid-cols-[44px_minmax(0,1fr)_280px]",
        leftPanelOpen && !rightPanelOpen && "lg:grid-cols-[220px_minmax(0,1fr)_44px]",
        !leftPanelOpen && !rightPanelOpen && "lg:grid-cols-[44px_minmax(0,1fr)_44px]",
      )}
    >
      <Card className={cn("p-4", !leftPanelOpen && "flex justify-center p-2")}>
        <IconButton
          size="icon-sm"
          label={leftPanelOpen ? t("builder.collapsePages") : t("builder.expandPages")}
          onClick={() => setLeftPanelOpen((open) => !open)}
        >
          {leftPanelOpen ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
        </IconButton>
        {leftPanelOpen ? <>
        <h2 className="text-sm font-semibold">{t("builder.pages")}</h2>
        <div className="mt-2 space-y-1">
          {pages.map((page, index) => (
            <button
              key={page.id}
              type="button"
              onClick={() => {
                setActivePageId(page.id);
                clearSelection();
              }}
              className={cn(
                "w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted",
                active?.id === page.id && "bg-muted font-medium",
              )}
            >
              {index + 1}. {page.name}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" className="mt-3" onClick={nextPage}>
          <PlusIcon className="size-3" /> {t("builder.addPage")}
        </Button>
        <div className="mt-5 flex items-center justify-between border-t pt-4">
          <h3 className="text-xs font-semibold">{t("builder.layers")}</h3>
          {currentSelection ? (
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              {t("builder.clearSelection")}
            </Button>
          ) : null}
        </div>
        <Input
          aria-label={t("builder.searchLayers")}
          placeholder={t("builder.searchLayers")}
          className="mt-2 h-8"
          value={layerSearch}
          onChange={(event) => setLayerSearch(event.target.value)}
        />
        <div className="mt-2 space-y-1">
          {!sections
            ? active?.blocks
                .filter(matches)
                .map((block) => blockLayer(block, 0))
            : visibleSections?.map((section, sectionIndex) => (
                <div key={section.id} className="space-y-1">
                  <div className="flex items-center gap-1 rounded px-1">
                    <button
                      type="button"
                      aria-pressed={section.id === selectedSectionId}
                      onClick={() => selectSection(section.id)}
                      className={cn(
                        "min-w-0 flex-1 truncate py-1 text-left text-xs hover:underline",
                        section.id === selectedSectionId && "font-medium",
                      )}
                    >
                      {section.name}
                    </button>
                    <IconButton
                      size="icon-sm"
                      label={t("builder.moveSectionUp")}
                      disabled={sectionIndex <= 0}
                      onClick={() => moveSection(sectionIndex, -1)}
                    >
                      <ArrowUpIcon className="size-3" />
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      label={t("builder.moveSectionDown")}
                      disabled={sectionIndex >= sections.length - 1}
                      onClick={() => moveSection(sectionIndex, 1)}
                    >
                      <ArrowDownIcon className="size-3" />
                    </IconButton>
                  </div>
                  {section.columns.map((column, columnIndex) => (
                    <div key={column.id} className="space-y-1">
                      <div className="flex items-center gap-1 rounded px-1 ps-3">
                        <button
                          type="button"
                          aria-pressed={column.id === selectedColumnId}
                          onClick={() => selectColumn(section.id, column.id)}
                          className={cn(
                            "min-w-0 flex-1 truncate py-1 text-left text-xs text-muted-foreground hover:underline",
                            column.id === selectedColumnId && "font-medium text-foreground",
                          )}
                        >
                          {t("builder.columnNumber", { number: columnIndex + 1 })}
                        </button>
                        <IconButton
                          size="icon-sm"
                          label={t("builder.moveColumnLeft")}
                          disabled={columnIndex <= 0}
                          onClick={() => moveColumn(section, columnIndex, -1)}
                        >
                          <ArrowLeftIcon className="size-3" />
                        </IconButton>
                        <IconButton
                          size="icon-sm"
                          label={t("builder.moveColumnRight")}
                          disabled={columnIndex >= section.columns.length - 1}
                          onClick={() => moveColumn(section, columnIndex, 1)}
                        >
                          <ArrowRightIcon className="size-3" />
                        </IconButton>
                      </div>
                      {column.blocks.map((block) => blockLayer(block, 2))}
                    </div>
                  ))}
                </div>
              ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("builder.elements", { count: blockCount })}
        </p>
        </> : null}
      </Card>

      <Card className="p-4">
        {active ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {sections ? (
              <>
                <Button size="sm" variant="outline" onClick={addSection}>
                  <PlusIcon className="size-3" /> {t("builder.addSection")}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {t("builder.starterSections")}
                </span>
                {PAGE_BUILDER_STARTER_SECTIONS.map((template) => (
                  <Button
                    key={template.id}
                    size="sm"
                    variant="outline"
                    onClick={() => addStarterSection(template)}
                  >
                    {t(`builder.starterSection.${template.id}.name`)}
                  </Button>
                ))}
                {allColumns.length > 0 ? (
                  <Select
                    value={targetColumn?.columnId ?? ""}
                    onValueChange={setTargetColumnId}
                  >
                    <SelectTrigger
                      className="h-8 w-40"
                      aria-label={t("builder.addToColumn")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allColumns.map((column) => (
                        <SelectItem key={column.columnId} value={column.columnId}>
                          {column.sectionIndex + 1}. {column.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </>
            ) : (
              <>
                <span className="text-xs text-muted-foreground">
                  {t("builder.singleListHint")}
                </span>
                <Button size="sm" variant="outline" onClick={convertToSections}>
                  {t("builder.organizeIntoSections")}
                </Button>
              </>
            )}
          </div>
        ) : null}
        <div className="mb-3 flex flex-wrap gap-2">
          <span className="text-xs text-muted-foreground">
            {t("common.quickAdd")}
          </span>
          {PAGE_BUILDER_BLOCK_TYPES.filter(
            (type) =>
              (type !== "countdown" || features.countdownTimers) &&
              (type !== "form" || features.forms),
          ).map((type) => (
            <Button
              key={type}
              size="sm"
              variant="outline"
              disabled={!active}
              onClick={() => addBlock(type)}
            >
              <PlusIcon className="size-3" /> {blockLabel(type)}
            </Button>
          ))}
          {PAGE_BUILDER_STARTER_BLOCKS.filter((template) => template.quickAdd !== false).map(
            (template) => (
              <Button
                key={template.id}
                size="sm"
                variant="outline"
                disabled={!active}
                onClick={() => addStarterBlocks(template)}
              >
                <PlusIcon className="size-3" />
                {t(`builder.starterBlock.${template.id}.name`)}
              </Button>
            ),
          )}
        </div>
        <div
          className="mx-auto overflow-hidden rounded-lg border bg-white"
          style={{
            width: widths[device],
            maxWidth: "100%",
            transform: `scale(${zoom / 100})`,
            transformOrigin: "top center",
          }}
        >
          {active ? (
            <div className="p-8 text-zinc-900">
              <h1 className="text-2xl font-semibold">{active.name}</h1>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
              >
                {!sections ? (
                  <SortableContext
                    items={active.blocks.map((block) => block.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {active.blocks.map(renderSortable)}
                  </SortableContext>
                ) : (
                  sections.map((section, sectionIndex) => (
                    <section
                      key={section.id}
                      className="my-4 rounded-xl border border-zinc-200 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label={t("builder.sectionName")}
                          value={section.name}
                          onChange={(event) =>
                            renameSection(section.id, event.target.value)
                          }
                          className="h-8 max-w-60"
                        />
                        <span className="text-xs text-muted-foreground">
                          {t("builder.sectionNumber", { number: sectionIndex + 1 })}
                        </span>
                        <div className="ms-auto flex items-center gap-1">
                          <IconButton
                            size="icon-sm"
                            label={t("builder.moveSectionUp")}
                            disabled={sectionIndex === 0}
                            onClick={() => moveSection(sectionIndex, -1)}
                          >
                            <ArrowUpIcon className="size-3" />
                          </IconButton>
                          <IconButton
                            size="icon-sm"
                            label={t("builder.moveSectionDown")}
                            disabled={sectionIndex === sections.length - 1}
                            onClick={() => moveSection(sectionIndex, 1)}
                          >
                            <ArrowDownIcon className="size-3" />
                          </IconButton>
                          <IconButton
                            size="icon-sm"
                            label={t("builder.deleteSection")}
                            onClick={() => deleteSection(section.id)}
                          >
                            <Trash2Icon className="size-3" />
                          </IconButton>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Select
                          value={String(section.columns.length)}
                          onValueChange={(value) =>
                            changeColumnCount(section, Number(value))
                          }
                        >
                          <SelectTrigger
                            className="h-8 w-36"
                            aria-label={t("builder.columns")}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[1, 2, 3, 4].map((count) => (
                              <SelectItem key={count} value={String(count)}>
                                {columnCountLabel(count)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {section.columns.length < 4 ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              changeColumnCount(section, section.columns.length + 1)
                            }
                          >
                            <PlusIcon className="size-3" />
                            {t("builder.addColumn")}
                          </Button>
                        ) : null}
                      </div>
                      <div
                        className="mt-3 grid gap-3"
                        style={{
                          gridTemplateColumns: `repeat(${device === "phone" ? 1 : section.columns.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {section.columns.map((column, columnIndex) => (
                          <ColumnDropArea
                            key={column.id}
                            columnId={column.id}
                            disabled={column.blocks.length > 0}
                            selected={column.id === selectedColumnId}
                            onSelect={() => selectColumn(section.id, column.id)}
                          >
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectColumn(section.id, column.id);
                                }}
                                className="text-xs font-medium"
                              >
                                {t("builder.columnNumber", {
                                  number: columnIndex + 1,
                                })}
                              </button>
                              <div className="ms-auto flex items-center gap-1">
                                <IconButton
                                  size="icon-sm"
                                  label={t("builder.moveColumnLeft")}
                                  disabled={columnIndex === 0}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    moveColumn(section, columnIndex, -1);
                                  }}
                                >
                                  <ArrowLeftIcon className="size-3" />
                                </IconButton>
                                <IconButton
                                  size="icon-sm"
                                  label={t("builder.moveColumnRight")}
                                  disabled={columnIndex === section.columns.length - 1}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    moveColumn(section, columnIndex, 1);
                                  }}
                                >
                                  <ArrowRightIcon className="size-3" />
                                </IconButton>
                                {section.columns.length > 1 ? (
                                  <IconButton
                                    size="icon-sm"
                                    label={t("builder.deleteColumn")}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      deleteColumn(section, column.id);
                                    }}
                                  >
                                    <Trash2Icon className="size-3" />
                                  </IconButton>
                                ) : null}
                              </div>
                            </div>
                            <SortableContext
                              items={column.blocks.map((block) => block.id)}
                              strategy={verticalListSortingStrategy}
                            >
                              {column.blocks.map(renderSortable)}
                            </SortableContext>
                            {column.blocks.length === 0 ? (
                              <p className="py-4 text-center text-xs text-muted-foreground">
                                {t("builder.emptyColumn")}
                              </p>
                            ) : null}
                          </ColumnDropArea>
                        ))}
                      </div>
                    </section>
                  ))
                )}
              </DndContext>
              {blockCount === 0 ? (
                <p className="mt-6 text-center text-sm text-muted-foreground">
                  {t("builder.emptyCanvas")}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="p-8 text-sm text-muted-foreground">
              {t("builder.emptyPages")}
            </p>
          )}
        </div>
        {document.kind === "funnels" ? (
          <div className="mt-5 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                {t("builder.splitTest")}
              </span>
              <Switch
                checked={document.splitTest.enabled}
                onCheckedChange={(checked) =>
                  onChange({
                    ...document,
                    splitTest: { ...document.splitTest, enabled: checked },
                  })
                }
              />
            </div>
            {document.splitTest.enabled ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label={t("builder.control")}
                  placeholder={t("builder.control")}
                  value={document.splitTest.control}
                  onChange={(event) =>
                    onChange({
                      ...document,
                      splitTest: {
                        ...document.splitTest,
                        control: event.target.value,
                      },
                    })
                  }
                />
                <Input
                  aria-label={t("builder.variation")}
                  placeholder={t("builder.variation")}
                  value={document.splitTest.variation}
                  onChange={(event) =>
                    onChange({
                      ...document,
                      splitTest: {
                        ...document.splitTest,
                        variation: event.target.value,
                      },
                    })
                  }
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card className={cn("p-4", !rightPanelOpen && "flex justify-center p-2")}>
        <IconButton
          size="icon-sm"
          label={rightPanelOpen ? t("builder.collapseSettings") : t("builder.expandSettings")}
          onClick={() => setRightPanelOpen((open) => !open)}
        >
          {rightPanelOpen ? <PanelRightCloseIcon /> : <PanelRightOpenIcon />}
        </IconButton>
        {rightPanelOpen ? <>
        <h2 className="text-sm font-semibold">
          {t("builder.elementSettings")}
        </h2>
        {active ? (
          <div className="mt-3 flex flex-col gap-3">
            <Field>
              <FieldLabel htmlFor={`${fieldId}-page-name`}>
                {t("builder.pageName")}
              </FieldLabel>
              <Input
                id={`${fieldId}-page-name`}
                value={active.name}
                onChange={(event) =>
                  setPages(
                    pages.map((page) =>
                      page.id === active.id
                        ? { ...page, name: event.target.value }
                        : page,
                    ),
                  )
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-page-address`}>
                {t("builder.pageAddress")}
              </FieldLabel>
              <Input
                id={`${fieldId}-page-address`}
                value={active.slug}
                onChange={(event) =>
                  setPages(
                    pages.map((page) =>
                      page.id === active.id
                        ? {
                            ...page,
                            slug: event.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]/g, "-"),
                          }
                        : page,
                    ),
                  )
                }
              />
            </Field>

            {selectedSection && !selectedBlock ? (
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold">
                  {t("builder.sectionSettings")}
                </p>
                <Field>
                  <FieldLabel htmlFor={`${fieldId}-section-name`}>
                    {t("builder.sectionName")}
                  </FieldLabel>
                  <Input
                    id={`${fieldId}-section-name`}
                    value={selectedSection.name}
                    onChange={(event) =>
                      renameSection(selectedSection.id, event.target.value)
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${fieldId}-section-columns`}>
                    {t("builder.columns")}
                  </FieldLabel>
                  <Select
                    value={String(selectedSection.columns.length)}
                    onValueChange={(value) =>
                      changeColumnCount(selectedSection, Number(value))
                    }
                  >
                    <SelectTrigger id={`${fieldId}-section-columns`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4].map((count) => (
                        <SelectItem key={count} value={String(count)}>
                          {columnCountLabel(count)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={selectedSectionIndex <= 0}
                    onClick={() => moveSection(selectedSectionIndex, -1)}
                  >
                    {t("common.moveUp")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={selectedSectionIndex >= (sections?.length ?? 0) - 1}
                    onClick={() => moveSection(selectedSectionIndex, 1)}
                  >
                    {t("common.moveDown")}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteSection(selectedSection.id)}
                  >
                    <Trash2Icon className="size-3" />
                    {t("builder.deleteSection")}
                  </Button>
                </div>
              </div>
            ) : null}

            {selectedSection && selectedColumn && !selectedBlock ? (
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold">
                  {t("builder.columnSettings")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("builder.columnNumber", { number: selectedColumnIndex + 1 })} ·{" "}
                  {t("builder.elements", { count: selectedColumn.blocks.length })}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={selectedColumnIndex <= 0}
                    onClick={() => moveColumn(selectedSection, selectedColumnIndex, -1)}
                  >
                    <ArrowLeftIcon aria-hidden /> {t("builder.moveColumnLeft")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={selectedColumnIndex >= selectedSection.columns.length - 1}
                    onClick={() => moveColumn(selectedSection, selectedColumnIndex, 1)}
                  >
                    {t("builder.moveColumnRight")} <ArrowRightIcon aria-hidden />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock("text")}
                  >
                    <PlusIcon className="size-3" /> {blockLabel("text")}
                  </Button>
                  {selectedSection.columns.length > 1 ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deleteColumn(selectedSection, selectedColumn.id)}
                    >
                      <Trash2Icon className="size-3" />
                      {t("builder.deleteColumn")}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {selectedBlock ? (
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold">
                  {t("builder.blockElement", {
                    name: blockLabel(selectedBlock.type),
                  })}
                </p>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-disabled={!selectedLocation || selectedLocation.index <= 0}
                    onClick={() => moveBlockAt(selectedLocation, -1)}
                  >
                    <ArrowUpIcon aria-hidden /> {t("common.moveUp")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-disabled={
                      !selectedLocation ||
                      selectedLocation.index >= selectedLocation.blocks.length - 1
                    }
                    onClick={() => moveBlockAt(selectedLocation, 1)}
                  >
                    <ArrowDownIcon aria-hidden /> {t("common.moveDown")}
                  </Button>
                  <span role="status" className="text-xs text-muted-foreground">
                    {t("builder.position", {
                      current: (selectedLocation?.index ?? 0) + 1,
                      total: selectedLocation?.blocks.length ?? 0,
                    })}
                  </span>
                </div>
                {selectedBlock.type !== "divider" &&
                selectedBlock.type !== "spacer" ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-content`}>
                      {selectedBlock.type === "image"
                        ? t("builder.altText")
                        : t("builder.content")}
                    </FieldLabel>
                    <Textarea
                      id={`${fieldId}-content`}
                      value={selectedBlock.content}
                      rows={3}
                      onChange={(event) =>
                        updateBlock({ content: event.target.value })
                      }
                    />
                  </Field>
                ) : null}
                {selectedBlock.type === "image" ||
                selectedBlock.type === "video" ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-media-url`}>
                      {t("builder.mediaUrl")}
                    </FieldLabel>
                    <Input
                      id={`${fieldId}-media-url`}
                      value={selectedBlock.settings["url"] ?? ""}
                      placeholder="https://example.com/media"
                      onChange={(event) =>
                        updateBlock({
                          settings: {
                            ...selectedBlock.settings,
                            url: event.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                ) : null}
                {selectedBlock.type === "form" ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-form`}>
                      {t("builder.choosePublishedForm")}
                    </FieldLabel>
                    <Select
                      value={selectedBlock.settings["formId"] ?? ""}
                      onValueChange={(id) =>
                        updateBlock({
                          settings: {
                            ...selectedBlock.settings,
                            formId: id ?? "",
                          },
                        })
                      }
                    >
                      <SelectTrigger id={`${fieldId}-form`}>
                        <SelectValue
                          placeholder={t("builder.choosePublishedForm")}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {formList?.items
                          .filter((form) => form.status === "published")
                          .map((form) => (
                            <SelectItem key={form.id} value={form.id}>
                              {form.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : null}
                {selectedBlock.type === "countdown" ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-timer`}>
                      {t("builder.countdownFallback")}
                    </FieldLabel>
                    <Select
                      value={selectedBlock.settings["timerId"] ?? ""}
                      onValueChange={(value) =>
                        updateBlock({
                          settings: {
                            ...selectedBlock.settings,
                            timerId: value ?? "",
                          },
                        })
                      }
                    >
                      <SelectTrigger id={`${fieldId}-timer`}>
                        <SelectValue placeholder={t("builder.chooseTimer")} />
                      </SelectTrigger>
                      <SelectContent>
                        {timers.data?.items.map((timer) => (
                          <SelectItem key={timer.id} value={timer.id}>
                            {timer.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : null}
                {document.kind === "funnels" && selectedBlock.type === "button" ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-step`}>
                      {t("builder.funnelStep")}
                    </FieldLabel>
                    <Select
                      value={selectedBlock.settings["stepId"] ?? ""}
                      onValueChange={(value) =>
                        updateBlock({ settings: setStepLink(selectedBlock, value ?? "").settings })
                      }
                    >
                      <SelectTrigger id={`${fieldId}-step`}>
                        <SelectValue placeholder={t("builder.noFunnelStep")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">{t("builder.noFunnelStep")}</SelectItem>
                        {pages
                          .filter((page) => page.id !== active.id)
                          .map((page) => (
                            <SelectItem key={page.id} value={page.id}>
                              {page.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("builder.funnelStepHint")}
                    </p>
                  </Field>
                ) : null}
                {sections && allColumns.length > 1 ? (
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-move-column`}>
                      {t("builder.moveBlockToColumn")}
                    </FieldLabel>
                    <Select
                      value={selectedLocation?.columnId ?? ""}
                      onValueChange={(value) => {
                        if (value) moveSelectedBlockToColumn(value);
                      }}
                    >
                      <SelectTrigger id={`${fieldId}-move-column`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {allColumns.map((column) => (
                          <SelectItem key={column.columnId} value={column.columnId}>
                            {column.sectionIndex + 1}. {column.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : null}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel htmlFor="style-color">
                      {t("common.color")}
                    </FieldLabel>
                    <Input
                      id="style-color"
                      type="color"
                      className="h-9 cursor-pointer p-1"
                      value={
                        /^#[\da-f]{6}$/i.test(
                          selectedBlock.settings["color"] ?? "",
                        )
                          ? selectedBlock.settings["color"]!
                          : "#000000"
                      }
                      onChange={(event) =>
                        updateStyle("color", event.target.value)
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="style-background">
                      {t("common.background")}
                    </FieldLabel>
                    <Input
                      id="style-background"
                      type="color"
                      className="h-9 cursor-pointer p-1"
                      value={
                        /^#[\da-f]{6}$/i.test(
                          selectedBlock.settings["background"] ?? "",
                        )
                          ? selectedBlock.settings["background"]!
                          : "#ffffff"
                      }
                      onChange={(event) =>
                        updateStyle("background", event.target.value)
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${fieldId}-align`}>
                      {t("builder.align")}
                    </FieldLabel>
                    <Select
                      value={selectedBlock.settings["align"] ?? ""}
                      onValueChange={(value) =>
                        updateStyle("align", value ?? "")
                      }
                    >
                      <SelectTrigger id={`${fieldId}-align`}>
                        <SelectValue placeholder={t("common.default")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">{t("common.default")}</SelectItem>
                        <SelectItem value="left">
                          {t("builder.left")}
                        </SelectItem>
                        <SelectItem value="center">
                          {t("builder.center")}
                        </SelectItem>
                        <SelectItem value="right">
                          {t("builder.right")}
                        </SelectItem>
                        <SelectItem value="justify">
                          {t("builder.justify")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="style-font-size">
                      {t("builder.fontSize")}
                    </FieldLabel>
                    <Input
                      id="style-font-size"
                      placeholder="16px"
                      value={selectedBlock.settings["fontSize"] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === "" || /^\d{1,3}px$/.test(value))
                          updateStyle("fontSize", value);
                      }}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="style-padding">
                      {t("builder.padding")}
                    </FieldLabel>
                    <Input
                      id="style-padding"
                      placeholder="8px 16px"
                      value={selectedBlock.settings["padding"] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (
                          value === "" ||
                          /^\d{1,3}px( \d{1,3}px){0,3}$/.test(value)
                        )
                          updateStyle("padding", value);
                      }}
                    />
                  </Field>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  className="mt-3"
                  onClick={() => removeBlock(selectedBlock.id)}
                >
                  <Trash2Icon className="size-3" />
                  {t("builder.deleteBlock", {
                    name: blockLabel(selectedBlock.type),
                  })}
                </Button>
              </div>
            ) : !currentSelection ? (
              <p className="text-xs text-muted-foreground">
                {t("builder.selectElement")} {t("builder.dragToReorder")}
              </p>
            ) : null}

            {features.brandBoards ? (
              <Field>
                <FieldLabel>{t("builder.brandBoard")}</FieldLabel>
                <Select
                  value={
                    (document.settings as Record<string, string>)[
                      "brandBoardId"
                    ] || "none"
                  }
                  onValueChange={(value) =>
                    onChange({
                      ...document,
                      settings: {
                        ...(document.settings as Record<string, string>),
                        brandBoardId: value === "none" ? "" : value,
                      },
                    } as SiteDocument)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("builder.defaultStyles")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      {t("builder.defaultStyles")}
                    </SelectItem>
                    {boards.data?.items.map((board) => (
                      <SelectItem key={board.id} value={board.id}>
                        {board.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}

            <Button
              size="sm"
              variant="destructive"
              onClick={deletePage}
              disabled={pages.length <= 1}
            >
              <Trash2Icon className="size-3" /> {t("builder.deletePage")}
            </Button>
            <Button size="sm" variant="outline" onClick={clonePage}>
              <CopyIcon className="size-3" /> {t("builder.clonePage")}
            </Button>
          </div>
        ) : null}
        </> : null}
      </Card>
    </div>
  );
}
