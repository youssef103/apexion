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
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@systemcraft/design-system/components";
import {
  emailTemplatePlainText,
  type EmailDocumentStyle,
  type EmailTemplateBlock,
  type EmailTemplateBlockType,
  type EmailTemplateDocument,
  type MarketingEmailTemplate,
  renderEmailTemplateBlocks,
  resolveMergeTokensInHtml,
} from "@systemcraft/shared";
import {
  BookmarkIcon,
  LayoutTemplateIcon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { orpc } from "@/lib/orpc/client";
import {
  MergeSampleSelect,
  useMergeCatalog,
  useMergeSamples,
} from "@/components/ui/merge-fields";
import { ALL_BLOCKS, BLOCK_META } from "./email-block-meta";
import { SortableBlockRow } from "./email-block-row";
import {
  addToCell,
  cloneBlocks,
  duplicateBlock,
  findBlock,
  MAX_TOP_LEVEL_BLOCKS,
  moveBlock,
  moveToNeighbourCell,
  newBlock,
  patchBlock,
  removeBlock,
  setColumnCount,
} from "./email-block-tree";
import { EmailChecksPanel } from "./email-checks-panel";
import { runEmailChecks } from "./email-checks";
import {
  EmailEditorProvider,
  focusKey,
  focusSelector,
  type EmailEditorActions,
  type FocusPart,
} from "./email-editor-context";
import { EmailPreview } from "./email-preview";
import { SaveBlockDialog, SavedBlocksDialog } from "./email-saved-blocks";
import { EmailStylePanel } from "./email-style-panel";
import { EmailTestSend } from "./email-test-send";
import {
  EmailTemplatesGallery,
  type AppliedTemplate,
} from "./email-templates-gallery";

const HISTORY_LIMIT = 100;

type Props = {
  value: EmailTemplateDocument;
  onChange: (document: EmailTemplateDocument) => void;
  /** Saved workspace templates offered in the gallery. */
  workspaceTemplates?: readonly MarketingEmailTemplate[];
  /** The separately edited plain-text companion, used by the pre-send checks. */
  plainText?: string;
  onPlainTextChange?: (text: string) => void;
  /** Called with a preset's suggested subject; the screen decides whether to use it. */
  onSubjectSuggestion?: (subject: string) => void;
  /**
   * Sends the current design to one address. When omitted the "Send test" box
   * is hidden, because the email stack has no single-recipient send yet.
   */
  onSendTest?: (
    address: string,
    options?: { sampleContactId?: string },
  ) => Promise<void>;
  /** The campaign's subject and preview text, so the checks can validate their merge fields. */
  subject?: string;
  previewText?: string;
};

export function EmailBlockEditor({
  value,
  onChange,
  workspaceTemplates = [],
  plainText = "",
  onPlainTextChange,
  onSubjectSuggestion,
  onSendTest,
  subject,
  previewText,
}: Props) {
  const t = useTranslations("marketing");
  const { blocks, style } = value;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saveTarget, setSaveTarget] = useState<{
    blocks: EmailTemplateBlock[];
    name: string;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [limitNote, setLimitNote] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  // Where focus goes once the next commit has rendered. Moving or removing the
  // focused row drops focus to the body, so the editor puts it back.
  const pendingFocus = useRef<{
    element?: HTMLElement;
    selectors: string[];
  } | null>(null);
  // Undo/redo live here so every edit path (typing, drag, add, remove, style,
  // template swap) shares one history of whole documents. Typing is coalesced
  // per block so Ctrl+Z undoes a burst, not one character.
  const [history, setHistory] = useState<{
    past: EmailTemplateDocument[];
    future: EmailTemplateDocument[];
  }>({ past: [], future: [] });
  const lastTyped = useRef<{ id: string; at: number } | null>(null);

  const features = useQuery(orpc.features.get.queryOptions());
  const snippetsEnabled = features.data?.snippets === true;

  const mergeCatalog = useMergeCatalog();
  const samples = useMergeSamples(
    mergeCatalog.customFields,
    features.data?.contacts === true,
  );
  const [sampleId, setSampleId] = useState<string | null>(null);
  const realSample = samples.real.find((option) => option.id === sampleId);
  // A chosen contact that is no longer in the list falls back to the generic sample.
  const activeSampleId = realSample ? sampleId : null;
  const sample = realSample?.contact ?? samples.generic;

  const html = useMemo(
    () => renderEmailTemplateBlocks({ version: 1, blocks, style }),
    [blocks, style],
  );
  const previewHtml = useMemo(
    () =>
      resolveMergeTokensInHtml(html, {
        contact: sample,
        customFields: mergeCatalog.customFields,
        customValues: mergeCatalog.customValues,
      }),
    [html, sample, mergeCatalog.customFields, mergeCatalog.customValues],
  );
  const checks = useMemo(
    () =>
      runEmailChecks({
        blocks,
        style,
        plainText,
        subject,
        previewText,
        merge: {
          groups: mergeCatalog.groups,
          skipNamespaces: mergeCatalog.skipNamespaces,
        },
      }),
    [
      blocks,
      style,
      plainText,
      subject,
      previewText,
      mergeCatalog.groups,
      mergeCatalog.skipNamespaces,
    ],
  );
  const hasErrors = checks.some((check) => check.severity === "error");
  const blockLimitNote =
    limitNote ||
    (blocks.length >= MAX_TOP_LEVEL_BLOCKS
      ? t("emails.builder.blockLimitReached", { max: MAX_TOP_LEVEL_BLOCKS })
      : "");

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const element = pending.element;
    if (
      element?.isConnected &&
      !(element instanceof HTMLButtonElement && element.disabled)
    ) {
      element.focus();
      return;
    }
    for (const selector of pending.selectors) {
      const target = rootRef.current?.querySelector<HTMLElement>(selector);
      if (target) {
        target.focus();
        return;
      }
    }
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const commit = useCallback(
    (next: EmailTemplateDocument, coalesceId?: string) => {
      const now = Date.now();
      const last = lastTyped.current;
      const coalesce =
        coalesceId !== undefined &&
        last?.id === coalesceId &&
        now - last.at < 1000;
      lastTyped.current =
        coalesceId !== undefined ? { id: coalesceId, at: now } : null;
      setLimitNote("");
      setHistory((current) => ({
        past: coalesce
          ? current.past
          : [...current.past, value].slice(-HISTORY_LIMIT),
        future: [],
      }));
      onChange(next);
    },
    [value, onChange],
  );

  const commitBlocks = (next: EmailTemplateBlock[], coalesceId?: string) =>
    commit({ ...value, blocks: next }, coalesceId);

  function undo() {
    const previous = history.past.at(-1);
    if (!previous) return;
    setHistory({
      past: history.past.slice(0, -1),
      future: [...history.future, value],
    });
    lastTyped.current = null;
    onChange(previous);
  }

  function redo() {
    const next = history.future.at(-1);
    if (!next) return;
    setHistory({
      past: [...history.past, value],
      future: history.future.slice(0, -1),
    });
    lastTyped.current = null;
    onChange(next);
  }

  /** Index of the top-level block that is, or contains, the selection. */
  function topLevelIndexOfSelection() {
    const found = selectedId ? findBlock(blocks, selectedId) : null;
    if (!found) return -1;
    if (found.location.kind === "top") return found.location.index;
    const parentId = found.location.parentId;
    return blocks.findIndex((block) => block.id === parentId);
  }

  function insertTopLevel(items: EmailTemplateBlock[]) {
    if (blocks.length + items.length > MAX_TOP_LEVEL_BLOCKS) {
      setLimitNote(
        t("emails.builder.blockLimitReached", { max: MAX_TOP_LEVEL_BLOCKS }),
      );
      return false;
    }
    const at = topLevelIndexOfSelection();
    const next = [...blocks];
    next.splice(at < 0 ? blocks.length : at + 1, 0, ...items);
    commitBlocks(next);
    return true;
  }

  function add(type: EmailTemplateBlockType) {
    const block = newBlock(type);
    if (insertTopLevel([block])) setSelectedId(block.id);
  }

  function announceMove(id: string, next: EmailTemplateBlock[]) {
    const found = findBlock(next, id);
    if (!found) return;
    const meta = BLOCK_META.get(found.block.type)!;
    const { location } = found;
    let total = next.length;
    if (location.kind === "cell") {
      const parent = next.find((block) => block.id === location.parentId);
      total =
        parent?.type === "columns" ? parent.cells[location.cell]!.length : 0;
    }
    setAnnouncement(
      t("emails.builder.movedBlock", {
        name: t(`emails.${meta.labelKey}`),
        position: location.index + 1,
        total,
      }),
    );
  }

  /** Focus plan for a row that just moved: keep the same control, else a sibling, else the header. */
  function movedFocus(
    id: string,
    same: FocusPart,
    others: FocusPart[],
    keepElement = true,
  ) {
    const active = document.activeElement;
    const row = document.getElementById(`email-block-${id}`);
    return {
      element:
        keepElement && active instanceof HTMLElement && row?.contains(active)
          ? active
          : undefined,
      selectors: [
        focusSelector(id, same),
        ...others.map((part) => focusSelector(id, part)),
        focusSelector(id, "header"),
      ],
    };
  }

  /** The row that takes over focus when `id` is deleted: next sibling, previous, parent, or the Add bar. */
  function focusAfterRemove(
    current: readonly EmailTemplateBlock[],
    id: string,
  ): string[] {
    const found = findBlock(current, id);
    if (!found) return [focusSelector("email", "add")];
    const { location } = found;
    let siblings: readonly EmailTemplateBlock[] = current;
    let fallback = focusSelector("email", "add");
    if (location.kind === "cell") {
      const parent = current.find((block) => block.id === location.parentId);
      siblings = parent?.type === "columns" ? parent.cells[location.cell]! : [];
      fallback = focusSelector(location.parentId, "header");
    }
    const neighbour =
      siblings[location.index + 1] ?? siblings[location.index - 1];
    return neighbour
      ? [focusSelector(neighbour.id, "header"), fallback]
      : [fallback];
  }

  const actions: EmailEditorActions = {
    selectedId,
    isOpen: (block) =>
      block.id === selectedId ||
      (block.type === "columns" &&
        selectedId !== null &&
        block.cells.some((cell) =>
          cell.some((child) => child.id === selectedId),
        )),
    select: setSelectedId,
    update: (id, patch) => commitBlocks(patchBlock(blocks, id, patch), id),
    duplicate: (id) => {
      const result = duplicateBlock(blocks, id);
      if (!result) {
        setLimitNote(t("emails.builder.blockLimit"));
        return;
      }
      commitBlocks(result.blocks);
      setSelectedId(result.id);
    },
    remove: (id) => {
      const next = removeBlock(blocks, id);
      pendingFocus.current = { selectors: focusAfterRemove(blocks, id) };
      commitBlocks(next);
      if (selectedId && !findBlock(next, selectedId)) setSelectedId(null);
    },
    move: (id, delta) => {
      const next = moveBlock(blocks, id, delta);
      if (next === blocks) return;
      pendingFocus.current = movedFocus(id, delta < 0 ? "up" : "down", [
        delta < 0 ? "down" : "up",
      ]);
      commitBlocks(next);
      announceMove(id, next);
    },
    moveToCell: (id, delta) => {
      const next = moveToNeighbourCell(blocks, id, delta);
      if (next === blocks) return;
      // The block remounts in its new cell, so only a selector can find it.
      pendingFocus.current = movedFocus(
        id,
        delta < 0 ? "cell-prev" : "cell-next",
        [delta < 0 ? "cell-next" : "cell-prev"],
        false,
      );
      commitBlocks(next);
    },
    addToCell: (parentId, cell, type) => {
      const block = newBlock(type);
      commitBlocks(addToCell(blocks, parentId, cell, block));
      setSelectedId(block.id);
    },
    setColumnCount: (id, count) => {
      const found = findBlock(blocks, id);
      if (found?.block.type !== "columns") return;
      commitBlocks(patchBlock(blocks, id, setColumnCount(found.block, count)));
    },
    saveAsBlock: snippetsEnabled
      ? (id) => {
          const found = findBlock(blocks, id);
          if (!found) return;
          setSaveTarget({
            blocks: cloneBlocks([found.block]),
            name: t(`emails.${BLOCK_META.get(found.block.type)!.labelKey}`),
          });
        }
      : undefined,
  };

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = blocks.findIndex((block) => block.id === active.id);
    const to = blocks.findIndex((block) => block.id === over.id);
    if (from < 0 || to < 0) return;
    commitBlocks(arrayMove(blocks, from, to));
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") {
      return;
    }
    // Inside a text field the browser's native undo owns the shortcut.
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea")) return;
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  }

  function applyTemplate({ document, subject }: AppliedTemplate) {
    commit({ version: 1, blocks: document.blocks, style: document.style });
    setSelectedId(null);
    if (subject) onSubjectSuggestion?.(subject);
  }

  function goToBlock(id: string) {
    setSelectedId(id);
    // The row only exists once its parent is open, so wait for the commit.
    requestAnimationFrame(() => {
      document
        .getElementById(`email-block-${id}`)
        ?.scrollIntoView({ block: "nearest" });
    });
  }

  function changeStyle(next: EmailDocumentStyle | undefined) {
    commit({ ...value, style: next }, "style");
  }

  return (
    <div
      ref={rootRef}
      className="grid gap-4 lg:grid-cols-2"
      onKeyDown={onKeyDown}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t("emails.addBlock")}
            className="flex flex-wrap items-center gap-1.5"
          >
            {ALL_BLOCKS.map((option, optionIndex) => (
              <Button
                key={option.type}
                data-focus-key={
                  optionIndex === 0 ? focusKey("email", "add") : undefined
                }
                type="button"
                variant="outline"
                size="sm"
                onClick={() => add(option.type)}
              >
                <option.icon className="size-4" />
                {t(`emails.${option.labelKey}`)}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setGalleryOpen(true)}
          >
            <LayoutTemplateIcon className="size-4" />
            {t("emails.builder.templates")}
          </Button>
          {snippetsEnabled ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSavedOpen(true)}
            >
              <BookmarkIcon className="size-4" />
              {t("emails.builder.savedBlocks")}
            </Button>
          ) : null}
          <div className="ms-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("emails.undo")}
              disabled={history.past.length === 0}
              onClick={undo}
            >
              <Undo2Icon className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("emails.redo")}
              disabled={history.future.length === 0}
              onClick={redo}
            >
              <Redo2Icon className="size-4" />
            </Button>
          </div>
        </div>

        <EmailStylePanel style={style} onChange={changeStyle} />

        {blocks.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("emails.blockEditorEmpty")}
          </p>
        ) : (
          <EmailEditorProvider value={actions}>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={blocks.map((block) => block.id)}
                strategy={verticalListSortingStrategy}
              >
                <ol className="flex flex-col gap-2">
                  {blocks.map((block, index) => (
                    <SortableBlockRow
                      key={block.id}
                      block={block}
                      index={index}
                      count={blocks.length}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          </EmailEditorProvider>
        )}
        <p className="text-xs text-muted-foreground">
          {t("emails.builder.shortcutsHint")}
        </p>
        <p
          role="status"
          aria-live="polite"
          className="text-xs font-medium text-destructive empty:hidden"
        >
          {blockLimitNote}
        </p>
        <div role="status" aria-live="polite" className="sr-only">
          {announcement}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <MergeSampleSelect
          value={activeSampleId}
          onValueChange={setSampleId}
          contacts={samples.real}
        />
        <p className="-mt-1 text-xs text-muted-foreground">
          {t("mergeFields.previewHint")}
        </p>
        <EmailPreview html={previewHtml} />
        <EmailChecksPanel
          checks={checks}
          onGoToBlock={goToBlock}
          onGeneratePlainText={
            onPlainTextChange
              ? () =>
                  onPlainTextChange(
                    emailTemplatePlainText({ version: 1, blocks, style }),
                  )
              : undefined
          }
        />
        {onSendTest ? (
          <EmailTestSend
            onSendTest={(address) =>
              onSendTest(address, {
                sampleContactId: activeSampleId ?? undefined,
              })
            }
            disabled={hasErrors}
          />
        ) : null}
      </div>

      <EmailTemplatesGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        workspaceTemplates={workspaceTemplates}
        hasContent={blocks.length > 0}
        onApply={applyTemplate}
      />
      {snippetsEnabled ? (
        <SavedBlocksDialog
          open={savedOpen}
          onOpenChange={setSavedOpen}
          onInsert={(saved) => {
            const copies = cloneBlocks(saved);
            if (insertTopLevel(copies)) setSelectedId(copies[0]?.id ?? null);
          }}
        />
      ) : null}
      {saveTarget ? (
        <SaveBlockDialog
          open
          onOpenChange={(open) => !open && setSaveTarget(null)}
          blocks={saveTarget.blocks}
          defaultName={saveTarget.name}
        />
      ) : null}
    </div>
  );
}
