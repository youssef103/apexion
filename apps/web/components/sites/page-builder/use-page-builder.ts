"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  nextAvailableSiteSlug,
  sanitizeGlobalStyleValue,
  type SiteDocument,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  clearStepReferences,
  clonePageWithNewIds,
  createStarterBlocks,
  createStarterSection,
  duplicateBlockInPage,
  duplicateSectionInPage,
  findBlockLocation,
  isSectionMode,
  removeBlockFromPage,
  removeColumnFromSection,
  removeSectionFromPage,
  setColumnCount as setSectionColumnCount,
  updateBlockInPage,
  type BuilderBlock,
  type BuilderPage,
  type BuilderSection,
} from "../page-builder-blocks";
import { createBlock, isBlockLocked } from "../page-builder-content";
import {
  arrayMove,
  copyBlock,
  copySection,
  createSection,
  ensureSections,
  insertBlocksInPage,
  insertSectionsAt,
  insertionAnchor,
  moveBlockBy,
  moveBlockInPage,
  moveSectionBy,
  moveSectionTo,
  parentSelection,
  pasteClipboard,
  patchSettings,
  reidBlock,
  reidSection,
  selectionExists,
  updateSection,
  type BuilderSelection,
  type ClipboardPayload,
  type InsertTarget,
  type PasteAnchor,
} from "../page-builder-state";
import {
  deviceBreakpoint,
  isHiddenAt,
  setVisibleAt,
  withGlobalValue,
  resetGlobalSettings,
  type StyleSettingsRecord,
} from "../page-builder-style";
import type { BuilderData } from "./contexts";
import type {
  BuilderActions,
  BuilderApi,
  BuilderDocument,
  BuilderView,
  PageBuilderProps,
} from "./types";
import { useStableCallbacks } from "./use-stable-callbacks";

const newId = () => crypto.randomUUID();

type SelectionTarget =
  | { kind: "block"; id: string }
  | { kind: "section"; id: string }
  | { kind: "column"; sectionId: string; id: string };

/** Loads the lookups the builder needs (forms, timers, brand boards) behind feature flags. */
export function useBuilderData(enableForms: boolean): BuilderData {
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
  const forms = useQuery({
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
    enabled: features.forms && enableForms,
  });
  return useMemo(
    () => ({
      features: {
        countdownTimers: Boolean(features.countdownTimers),
        forms: Boolean(features.forms),
          brandBoards: Boolean(features.brandBoards),
          contacts: Boolean(features.contacts),
      },
      timers:
        timers.data?.items.map((item) => ({
          id: item.id,
          name: item.name,
          template: item.template,
          endsAt: item.endsAt,
          createdAt: item.createdAt,
          settings: item.settings,
        })) ?? [],
      timersLoading: timers.isLoading,
      boards: boards.data?.items.map((item) => ({ id: item.id, name: item.name })) ?? [],
      forms:
        forms.data?.items.map((item) => ({
          id: item.id,
          name: item.name,
          status: item.status,
        })) ?? [],
    }),
    [features, timers.data, timers.isLoading, boards.data, forms.data],
  );
}

/**
 * Builder state and every mutation. The returned `actions` object never changes
 * identity, so memoized canvas pieces can hold it without re-rendering.
 */
export function usePageBuilder({
  document,
  onChange,
  device,
  activePageId,
  setActivePageId,
}: Omit<PageBuilderProps, "zoom" | "extensions">) {
  const t = useTranslations("sites");
  const translate = (key: string) => t(key);
  const sectionName = (number: number) => t("builder.sectionDefaultName", { number });

  const pages = (document.kind === "funnels" ? document.steps : document.pages) as BuilderPage[];
  const active = pages.find((page) => page.id === activePageId) ?? pages[0] ?? null;
  const [rawSelection, setSelection] = useState<BuilderSelection | null>(null);
  const [clipboard, setClipboard] = useState<ClipboardPayload | null>(null);
  const selection = active && selectionExists(active, rawSelection) ? rawSelection : null;

  const selectedBlockLocation =
    active && selection?.kind === "block" ? findBlockLocation(active, selection.id) : null;
  const selectedBlock = selectedBlockLocation
    ? (selectedBlockLocation.blocks[selectedBlockLocation.index] ?? null)
    : null;
  const selectedSectionId =
    selection?.kind === "section"
      ? selection.id
      : selection?.kind === "column"
        ? selection.sectionId
        : (selectedBlockLocation?.sectionId ?? null);
  const selectedSection =
    selection && selection.kind !== "block"
      ? (active?.sections?.find((section) => section.id === selectedSectionId) ?? null)
      : null;

  const setPages = (next: BuilderPage[]) =>
    onChange(
      document.kind === "funnels"
        ? { ...document, steps: next }
        : { ...document, pages: next },
    );

  const commitPage = (update: (page: BuilderPage) => BuilderPage) => {
    if (!active) return;
    const next = update(active);
    if (next === active) return;
    setPages(pages.map((page) => (page.id === active.id ? next : page)));
  };

  const select = (next: SelectionTarget) => {
    if (active) setSelection({ ...next, pageId: active.id });
  };

  const insertBlocksReid = (blocks: BuilderBlock[], explicit?: InsertTarget) => {
    const target = explicit ?? insertionAnchor(active!, selection);
    const fresh = blocks.map((block) => reidBlock(block, newId));
    if (fresh.length === 0) return;
    commitPage((page) => insertBlocksInPage(page, fresh, target));
    select({ kind: "block", id: fresh[fresh.length - 1]!.id });
  };

  const guardUnlocked = (id: string) => {
    const location = active ? findBlockLocation(active, id) : null;
    const block = location?.blocks[location.index];
    return !block || !isBlockLocked(block);
  };

  const pasteAnchor = (): PasteAnchor | null =>
    selection?.kind === "block"
      ? { kind: "block", blockId: selection.id }
      : selection?.kind === "column"
        ? { kind: "column", sectionId: selection.sectionId, columnId: selection.id }
        : selection?.kind === "section"
          ? { kind: "section", sectionId: selection.id }
          : null;

  const removeBlock = (id: string) => {
    if (!active || !guardUnlocked(id)) return;
    const location = findBlockLocation(active, id);
    const neighbour = location
      ? (location.blocks[location.index + 1] ?? location.blocks[location.index - 1])
      : undefined;
    commitPage((page) => removeBlockFromPage(page, id));
    if (selection?.kind === "block" && selection.id === id) {
      if (neighbour) select({ kind: "block", id: neighbour.id });
      else setSelection(null);
    }
  };

  const duplicateBlock = (id: string) => {
    if (!active) return;
    const result = duplicateBlockInPage(active, id);
    if (!result.blockId) return;
    commitPage(() => result.page);
    select({ kind: "block", id: result.blockId });
  };

  const duplicateSection = (id: string) => {
    if (!active) return;
    const prepared = ensureSections(active, sectionName(1));
    const result = duplicateSectionInPage(prepared, id, (name) =>
      t("builder.sectionCopy", { name }),
    );
    if (!result.sectionId) return;
    commitPage(() => result.page);
    select({ kind: "section", id: result.sectionId });
  };

  const moveBlock = (id: string, delta: -1 | 1) => {
    if (!guardUnlocked(id)) return;
    commitPage((page) => moveBlockBy(page, id, delta));
  };

  const moveSection = (id: string, delta: number) => {
    commitPage((page) => moveSectionBy(page, id, delta));
  };

  const fns = {
    getPage: () => active,
    getPages: () => pages,
    getSelection: () => selection,
    selectBlock: (id: string) => select({ kind: "block", id }),
    selectSection: (id: string) => select({ kind: "section", id }),
    selectColumn: (sectionId: string, id: string) => select({ kind: "column", sectionId, id }),
    clearSelection: () => setSelection(null),
    selectParent: () => {
      if (!active) return;
      const parent = parentSelection(active, selection);
      setSelection(parent);
    },

    setActivePage: (id: string) => {
      setActivePageId(id);
      setSelection(null);
    },
    addPage: () => {
      const page: BuilderPage = {
        id: newId(),
        name: t("builder.pageNumber", { number: pages.length + 1 }),
        slug: nextAvailableSiteSlug(`page-${pages.length + 1}`, pages),
        blocks: [],
        seo: { title: "", description: "" },
      };
      setPages([...pages, page]);
      setActivePageId(page.id);
      setSelection(null);
    },
    clonePage: () => {
      if (!active) return;
      const copy = clonePageWithNewIds(active);
      copy.name = t("builder.pageCopy", { name: active.name });
      copy.slug = nextAvailableSiteSlug(`${active.slug}-copy`, pages);
      setPages([...pages, copy]);
      setActivePageId(copy.id);
      setSelection(null);
    },
    deletePage: () => {
      if (!active || pages.length <= 1) return;
      const removedId = active.id;
      setPages(
        pages
          .filter((page) => page.id !== removedId)
          .map((page) => clearStepReferences(page, removedId)),
      );
      setActivePageId(null);
      setSelection(null);
    },
    renamePage: (name: string) => commitPage((page) => ({ ...page, name })),
    setPageSlug: (slug: string) => commitPage((page) => ({ ...page, slug })),
    updatePage: commitPage,
    updateDocument: (
      update: (document: BuilderDocument) => BuilderDocument,
      options?: { forceBoundary?: boolean },
    ) => onChange(update(document), options),

    addSection: (index?: number, columns = 1) => {
      if (!active) return;
      const count = isSectionMode(active) ? active.sections!.length : 1;
      const section = createSection(sectionName(count + 1), columns, newId);
      commitPage((page) => insertSectionsAt(page, [section], index, sectionName(1), newId));
      select({ kind: "section", id: section.id });
    },
    addStarterSection: (template: Parameters<typeof createStarterSection>[0], index?: number) => {
      const section = createStarterSection(
        template,
        translate,
        t(`builder.starterSection.${template.id}.name`),
        newId,
      );
      commitPage((page) => insertSectionsAt(page, [section], index, sectionName(1), newId));
      select({ kind: "section", id: section.id });
    },
    insertSections: (sections: BuilderSection[], index?: number) => {
      const fresh = sections.map((section) => reidSection(section, newId));
      if (fresh.length === 0) return;
      commitPage((page) => insertSectionsAt(page, fresh, index, sectionName(1), newId));
      select({ kind: "section", id: fresh[0]!.id });
    },
    organizeIntoSections: () => {
      commitPage((page) => ensureSections(page, sectionName(1), newId));
      setSelection(null);
    },
    duplicateSection,
    removeSection: (id: string) => {
      commitPage((page) => removeSectionFromPage(page, id));
      if (selectedSectionId === id) setSelection(null);
    },
    moveSection,
    moveSectionTo: (id: string, index: number) => commitPage((page) => moveSectionTo(page, id, index)),
    renameSection: (id: string, name: string) =>
      commitPage((page) => updateSection(page, id, (section) => ({ ...section, name }))),
    setSectionSettings: (id: string, settings: Record<string, string>) =>
      commitPage((page) => updateSection(page, id, (section) => ({ ...section, settings }))),
    updateSection: (id: string, update: (section: BuilderSection) => BuilderSection) =>
      commitPage((page) => updateSection(page, id, update)),
    setColumnCount: (sectionId: string, count: number) =>
      commitPage((page) =>
        updateSection(page, sectionId, (section) => setSectionColumnCount(section, count, newId)),
      ),
    moveColumn: (sectionId: string, columnId: string, delta: number) =>
      commitPage((page) =>
        updateSection(page, sectionId, (section) => {
          const from = section.columns.findIndex((column) => column.id === columnId);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= section.columns.length) return section;
          return { ...section, columns: arrayMove(section.columns, from, to) };
        }),
      ),
    deleteColumn: (sectionId: string, columnId: string) => {
      commitPage((page) =>
        updateSection(page, sectionId, (section) => removeColumnFromSection(section, columnId)),
      );
      if (selection?.kind === "column" && selection.id === columnId) setSelection(null);
    },

    addBlock: (type: BuilderBlock["type"], target?: InsertTarget) => {
      if (!active) return;
      const block = createBlock(type, translate, newId);
      const at = target ?? insertionAnchor(active, selection);
      commitPage((page) => insertBlocksInPage(page, [block], at));
      select({ kind: "block", id: block.id });
    },
    addStarterBlocks: (
      template: Parameters<typeof createStarterBlocks>[0],
      target?: InsertTarget,
    ) => {
      if (!active) return;
      const blocks = createStarterBlocks(template, translate, newId);
      const at = target ?? insertionAnchor(active, selection);
      commitPage((page) => insertBlocksInPage(page, blocks, at));
      if (blocks.length) select({ kind: "block", id: blocks[blocks.length - 1]!.id });
    },
    insertBlocks: (blocks: BuilderBlock[], target?: InsertTarget) => {
      if (!active) return;
      insertBlocksReid(blocks, target);
    },
    duplicateBlock,
    removeBlock,
    moveBlock,
    moveBlockTo: (id: string, target: InsertTarget) => {
      if (!guardUnlocked(id)) return;
      commitPage((page) => moveBlockInPage(page, id, target));
    },
    updateBlock: (id: string, patch: Partial<BuilderBlock>) =>
      commitPage((page) => updateBlockInPage(page, id, patch)),
    setBlockSettings: (id: string, settings: Record<string, string>) =>
      commitPage((page) => updateBlockInPage(page, id, { settings })),
    toggleLock: (id: string) => {
      if (!active) return;
      const location = findBlockLocation(active, id);
      const block = location?.blocks[location.index];
      if (!block) return;
      commitPage((page) =>
        updateBlockInPage(page, id, {
          settings: patchSettings(block.settings, { locked: isBlockLocked(block) ? undefined : "1" }),
        }),
      );
    },
    toggleVisibility: (kind: "section" | "block", id: string) => {
      if (!active) return;
      const breakpoint = deviceBreakpoint(device);
      if (kind === "section") {
        const section = active.sections?.find((candidate) => candidate.id === id);
        if (!section) return;
        const hidden = isHiddenAt(section.settings, breakpoint, "section");
        commitPage((page) =>
          updateSection(page, id, (item) => ({
            ...item,
            settings: setVisibleAt(item.settings ?? {}, breakpoint, hidden, "section"),
          })),
        );
        return;
      }
      const location = findBlockLocation(active, id);
      const block = location?.blocks[location.index];
      if (!block) return;
      const scope = block.type === "spacer" ? "spacer" : "block";
      const hidden = isHiddenAt(block.settings, breakpoint, scope);
      commitPage((page) =>
        updateBlockInPage(page, id, {
          settings: setVisibleAt(block.settings, breakpoint, hidden, scope),
        }),
      );
    },
    renameLayer: (kind: "section" | "block", id: string, name: string) => {
      const clean = name.trim();
      if (kind === "section") {
        if (clean) commitPage((page) => updateSection(page, id, (section) => ({ ...section, name })));
        return;
      }
      if (!active) return;
      const location = findBlockLocation(active, id);
      const block = location?.blocks[location.index];
      if (!block) return;
      commitPage((page) =>
        updateBlockInPage(page, id, {
          settings: patchSettings(block.settings, { layerName: clean ? name.slice(0, 60) : undefined }),
        }),
      );
    },

    copySelection: () => {
      if (!active) return;
      const payload =
        selection?.kind === "block"
          ? copyBlock(active, selection.id)
          : selectedSectionId
            ? copySection(active, selectedSectionId)
            : null;
      if (payload) setClipboard(payload);
    },
    pasteSelection: () => {
      if (!active || !clipboard) return;
      const result = pasteClipboard(active, clipboard, pasteAnchor(), sectionName(1), newId);
      commitPage(() => result.page);
      if (result.selected) select(result.selected);
    },
    duplicateSelection: () => {
      if (selection?.kind === "block") duplicateBlock(selection.id);
      else if (selectedSectionId) duplicateSection(selectedSectionId);
    },
    deleteSelection: () => {
      if (selection?.kind === "block") removeBlock(selection.id);
    },
    moveSelection: (delta: -1 | 1) => {
      if (selection?.kind === "block") moveBlock(selection.id, delta);
      else if (selection?.kind === "section") moveSection(selection.id, delta);
    },

    setGlobalStyle: (key: string, raw: string) => {
      const result = withGlobalValue(
        document.settings as StyleSettingsRecord,
        key,
        raw,
        sanitizeGlobalStyleValue,
      );
      if (result.valid) onChange({ ...document, settings: result.settings } as SiteDocument);
      return result.valid;
    },
    resetGlobalStyles: () => {
      const next = resetGlobalSettings(document.settings as StyleSettingsRecord);
      onChange({ ...document, settings: next } as SiteDocument);
    },
    setDocumentSetting: (key: string, value: string) =>
      onChange({
        ...document,
        settings: patchSettings(document.settings as StyleSettingsRecord, { [key]: value }),
      } as SiteDocument),
    setSplitTest: (patch: Partial<{ enabled: boolean; control: string; variation: string }>) => {
      if (document.kind !== "funnels") return;
      onChange({ ...document, splitTest: { ...document.splitTest, ...patch } });
    },
  } satisfies BuilderActions;

  const actions: BuilderActions = useStableCallbacks(fns);

  const view: BuilderView = {
    document: document as BuilderDocument,
    pages,
    active,
    device,
    selection,
    selectedBlock,
    selectedSection,
    selectedColumnId: selection?.kind === "column" ? selection.id : null,
    clipboard,
    hasClipboard: clipboard !== null,
  };

  const api: BuilderApi = useMemo(
    () => ({
      getPage: actions.getPage,
      getPages: actions.getPages,
      getSelection: actions.getSelection,
      insertSections: actions.insertSections,
      insertBlocks: actions.insertBlocks,
      updatePage: actions.updatePage,
      updateDocument: actions.updateDocument,
      updateBlock: actions.updateBlock,
      updateSection: actions.updateSection,
      selectBlock: actions.selectBlock,
      selectSection: actions.selectSection,
    }),
    [actions],
  );

  return { view, actions, api };
}
