"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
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
  ArrowUpIcon,
  CopyIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  nextAvailableSiteSlug,
  type SiteDocument,
  type SitePage,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { PAGE_BUILDER_BLOCK_TYPES } from "./page-builder-blocks";

const VisualBuilder = dynamic(
  () => import("./visual-builder").then((module) => module.VisualBuilder),
  { ssr: false },
);

const newId = () => crypto.randomUUID();

function safeUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("https://")) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

type BuilderDocument = Extract<SiteDocument, { kind: "funnels" | "websites" }>;
type Block = SitePage["blocks"][number];

type StyleKey = "color" | "background" | "align" | "fontSize" | "padding";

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
      onClick={onSelect}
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
      <Button
        size="icon"
        variant="ghost"
        className="absolute end-1 top-1 transition-opacity duration-150 ease-out-expo group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none pointer-fine:opacity-0"
        aria-label={t("builder.deleteBlock", {
          name: t(`builder.block.${block.type}`),
        })}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <Trash2Icon className="size-3" />
      </Button>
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
  const blockLabel = (type: Block["type"]) => t(`builder.block.${type}`);
  const pages = document.kind === "funnels" ? document.steps : document.pages;
  const setPages = (next: SitePage[]) =>
    onChange(
      document.kind === "funnels"
        ? { ...document, steps: next }
        : { ...document, pages: next },
    );
  const active =
    pages.find((page) => page.id === activePageId) ?? pages[0] ?? null;
  const widths = { desktop: "100%", tablet: "768px", phone: "390px" } as const;
  const fieldId = useId();
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [layerSearch, setLayerSearch] = useState("");
  const visual =
    active?.visual ??
    ({
      enabled: false,
      preset: "webpage",
      html: "",
      css: "",
    } as const);
  function updateVisual(patch: Partial<NonNullable<SitePage["visual"]>>) {
    if (!active) return;
    setPages(
      pages.map((page) =>
        page.id === active.id
          ? { ...page, visual: { ...visual, ...patch } }
          : page,
      ),
    );
  }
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
  const selectedBlock =
    (!visual.enabled &&
      active?.blocks.find((block) => block.id === selectedBlockId)) ||
    null;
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
  const selectedBlockIndex =
    selectedBlock && active ? active.blocks.indexOf(selectedBlock) : -1;
  const blockCount = active?.blocks.length ?? 0;

  function nextPage() {
    const page: SitePage = {
      id: newId(),
      name: `Page ${pages.length + 1}`,
      slug: nextAvailableSiteSlug(`page-${pages.length + 1}`, pages),
      blocks: [],
      seo: { title: "", description: "" },
    };
    setPages([...pages, page]);
    setActivePageId(page.id);
  }

  function addBlock(type: Block["type"]) {
    if (!active) return;
    const content =
      type === "heading"
        ? "Your headline"
        : type === "text"
          ? "Your text"
          : type === "button"
            ? "https://example.com Click here"
            : "";
    const block: Block = { id: newId(), type, content, settings: {} };
    setPages(
      pages.map((page) =>
        page.id === active.id
          ? { ...page, blocks: [...page.blocks, block] }
          : page,
      ),
    );
    setSelectedBlockId(block.id);
  }

  function updateBlock(patch: Partial<Block>) {
    if (!active || !selectedBlockId) return;
    setPages(
      pages.map((page) =>
        page.id === active.id
          ? {
              ...page,
              blocks: page.blocks.map((block) =>
                block.id === selectedBlockId ? { ...block, ...patch } : block,
              ),
            }
          : page,
      ),
    );
  }

  function updateStyle(key: StyleKey, value: string) {
    if (!selectedBlock) return;
    updateBlock({ settings: { ...selectedBlock.settings, [key]: value } });
  }

  function removeBlock(id: string) {
    if (!active) return;
    setPages(
      pages.map((page) =>
        page.id === active.id
          ? { ...page, blocks: page.blocks.filter((block) => block.id !== id) }
          : page,
      ),
    );
    if (selectedBlockId === id) setSelectedBlockId(null);
  }

  function moveBlock(oldIndex: number, newIndex: number) {
    if (
      !active ||
      oldIndex < 0 ||
      oldIndex >= active.blocks.length ||
      newIndex < 0 ||
      newIndex >= active.blocks.length ||
      oldIndex === newIndex
    )
      return;
    setPages(
      pages.map((page) =>
        page.id === active.id
          ? { ...page, blocks: arrayMove(page.blocks, oldIndex, newIndex) }
          : page,
      ),
    );
  }

  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    if (!active || !over) return;
    moveBlock(
      active.blocks.findIndex((block) => block.id === dragged.id),
      active.blocks.findIndex((block) => block.id === over.id),
    );
  }

  function renderBlock(block: Block) {
    switch (block.type) {
      case "heading":
        return <h2 className="text-xl font-semibold">{block.content}</h2>;
      case "text":
        return <p className="text-sm whitespace-pre-wrap">{block.content}</p>;
      case "button": {
        const match = /^(https?:\/\/\S+)\s+(.*)$/.exec(block.content);
        return (
          <a
            href={match?.[1] ?? "#"}
            className="inline-block rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"
            style={{
              color: block.settings["color"] || undefined,
              background: block.settings["background"] || undefined,
            }}
          >
            {match?.[2] ?? block.content}
          </a>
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
      default:
        return (
          <p className="text-sm">{block.content || blockLabel(block.type)}</p>
        );
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_280px]">
      <Card className="p-4">
        <h2 className="text-sm font-semibold">{t("builder.pages")}</h2>
        <div className="mt-2 space-y-1">
          {pages.map((page, index) => (
            <button
              key={page.id}
              type="button"
              onClick={() => {
                setActivePageId(page.id);
                setSelectedBlockId(null);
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
        {!visual.enabled ? (
          <div className="mt-5 border-t pt-4">
            <h3 className="text-xs font-semibold">{t("builder.layers")}</h3>
            <Input
              aria-label={t("builder.searchLayers")}
              placeholder={t("builder.searchLayers")}
              className="mt-2 h-8"
              value={layerSearch}
              onChange={(event) => setLayerSearch(event.target.value)}
            />
            <div className="mt-2 space-y-1">
              {active?.blocks
                .filter((block) =>
                  blockLabel(block.type)
                    .toLowerCase()
                    .includes(layerSearch.trim().toLowerCase()),
                )
                .map((block) => (
                  <button
                    key={block.id}
                    type="button"
                    aria-pressed={block.id === selectedBlockId}
                    onClick={() => setSelectedBlockId(block.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-muted",
                      block.id === selectedBlockId && "bg-muted font-medium",
                    )}
                  >
                    <GripVerticalIcon className="size-3 text-muted-foreground" />
                    {blockLabel(block.type)}
                  </button>
                ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("builder.elements", { count: active?.blocks.length ?? 0 })}
            </p>
          </div>
        ) : null}
      </Card>

      <Card className="p-4">
        {active ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-muted/60 p-1">
              <button
                type="button"
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  !visual.enabled && "bg-background shadow-sm",
                )}
                aria-pressed={!visual.enabled}
                onClick={() =>
                  visual.enabled && updateVisual({ enabled: false })
                }
              >
                {t("builder.blocksMode")}
              </button>
              <button
                type="button"
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  visual.enabled && "bg-background shadow-sm",
                )}
                aria-pressed={visual.enabled}
                onClick={() =>
                  !visual.enabled && updateVisual({ enabled: true })
                }
              >
                {t("builder.visualMode")}
              </button>
            </div>
            {visual.enabled ? (
              <Select
                value={visual.preset}
                items={{
                  webpage: t("builder.webpage"),
                  newsletter: t("builder.newsletter"),
                }}
                onValueChange={(value) => {
                  if (value === "webpage" || value === "newsletter") {
                    updateVisual({ preset: value });
                  }
                }}
              >
                <SelectTrigger
                  className="h-8 w-36"
                  aria-label={t("builder.visualType")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="webpage">
                    {t("builder.webpage")}
                  </SelectItem>
                  <SelectItem value="newsletter">
                    {t("builder.newsletter")}
                  </SelectItem>
                </SelectContent>
              </Select>
            ) : null}
          </div>
        ) : null}
        {active && visual.enabled ? (
          <VisualBuilder
            key={active.id}
            preset={visual.preset}
            html={visual.html}
            css={visual.css}
            device={device}
            zoom={zoom}
            onChange={updateVisual}
          />
        ) : null}
        {!visual.enabled ? (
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
          </div>
        ) : null}
        {!visual.enabled ? (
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
                  <SortableContext
                    items={active.blocks.map((block) => block.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {active.blocks.map((block) => (
                      <SortableBlock
                        key={block.id}
                        block={block}
                        selected={block.id === selectedBlockId}
                        onSelect={() => setSelectedBlockId(block.id)}
                        onDelete={() => removeBlock(block.id)}
                        render={renderBlock}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
                {active.blocks.length === 0 ? (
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
        ) : null}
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

      <Card className="p-4">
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
                    aria-disabled={selectedBlockIndex <= 0}
                    onClick={() =>
                      moveBlock(selectedBlockIndex, selectedBlockIndex - 1)
                    }
                  >
                    <ArrowUpIcon aria-hidden /> {t("common.moveUp")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-disabled={selectedBlockIndex >= blockCount - 1}
                    onClick={() =>
                      moveBlock(selectedBlockIndex, selectedBlockIndex + 1)
                    }
                  >
                    <ArrowDownIcon aria-hidden /> {t("common.moveDown")}
                  </Button>
                  <span role="status" className="text-xs text-muted-foreground">
                    {t("builder.position", {
                      current: selectedBlockIndex + 1,
                      total: blockCount,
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
              </div>
            ) : !visual.enabled ? (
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
              onClick={() => {
                if (pages.length <= 1) return;
                setPages(pages.filter((page) => page.id !== active.id));
                setActivePageId(null);
                setSelectedBlockId(null);
              }}
              disabled={pages.length <= 1}
            >
              <Trash2Icon className="size-3" /> {t("builder.deletePage")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const copy = {
                  ...active,
                  id: newId(),
                  name: t("builder.pageCopy", { name: active.name }),
                  slug: nextAvailableSiteSlug(`${active.slug}-copy`, pages),
                };
                setPages([...pages, copy]);
                setActivePageId(copy.id);
                setSelectedBlockId(null);
              }}
            >
              <CopyIcon className="size-3" /> {t("builder.clonePage")}
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
