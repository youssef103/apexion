import type { ReactNode } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import type {
  BlockType,
  BuilderBlock,
  BuilderPage,
  BuilderSection,
  StarterBlockTemplate,
  StarterSectionTemplate,
} from "../page-builder-blocks";
import type { Device } from "../page-builder-style";
import type {
  BuilderSelection,
  ClipboardPayload,
  InsertTarget,
} from "../page-builder-state";

export type BuilderDocument = Extract<SiteDocument, { kind: "funnels" | "websites" }>;

/** The editor shell's contract with the builder. Frozen; extensions are optional. */
export type PageBuilderProps = {
  document: BuilderDocument;
  onChange: (next: SiteDocument, options?: { forceBoundary?: boolean }) => void;
  device: Device;
  zoom: number;
  activePageId: string | null;
  setActivePageId: (id: string | null) => void;
  extensions?: PageBuilderExtensions;
};

/**
 * What an extension (section library, templates, AI) can do to the page. Every
 * function is stable across renders; `page` and `pages` are the live values.
 */
export type BuilderApi = {
  /** Live reads: call them from an event handler, not during render. */
  getPage: () => BuilderPage | null;
  getPages: () => BuilderPage[];
  getSelection: () => BuilderSelection | null;
  /** Inserts sections (fresh ids are applied) at an index, default the end. */
  insertSections: (sections: BuilderSection[], index?: number) => void;
  /** Inserts blocks (fresh ids are applied) at a target, default after the selection. */
  insertBlocks: (blocks: BuilderBlock[], target?: InsertTarget) => void;
  updatePage: (update: (page: BuilderPage) => BuilderPage) => void;
  updateDocument: (
    update: (document: BuilderDocument) => BuilderDocument,
    options?: { forceBoundary?: boolean },
  ) => void;
  updateBlock: (id: string, patch: Partial<BuilderBlock>) => void;
  updateSection: (id: string, update: (section: BuilderSection) => BuilderSection) => void;
  selectBlock: (id: string) => void;
  selectSection: (id: string) => void;
};

export type BuilderRailTab = {
  id: string;
  label: string;
  icon: ReactNode;
  render: (api: BuilderApi) => ReactNode;
};

/**
 * Extension points. Nothing renders for an absent entry, so the builder shows
 * no placeholder UI until a feature supplies one.
 */
export type PageBuilderExtensions = {
  /** Extra tabs in the left rail, after Pages, Layers and Add. */
  leftTabs?: BuilderRailTab[];
  /** Extra actions in the selected block's floating toolbar. */
  blockToolbar?: (api: BuilderApi, block: BuilderBlock) => ReactNode;
  /** Extra actions in a section's toolbar. */
  sectionToolbar?: (api: BuilderApi, section: BuilderSection) => ReactNode;
  /** Extra entries in the "add section" menu (at `index`) after the built-in ones. */
  insertMenu?: (api: BuilderApi, index: number, close: () => void) => ReactNode;
};

export type BuilderActions = {
  getPage: () => BuilderPage | null;
  getPages: () => BuilderPage[];
  getSelection: () => BuilderSelection | null;
  // selection
  selectBlock: (id: string) => void;
  selectSection: (id: string) => void;
  selectColumn: (sectionId: string, id: string) => void;
  clearSelection: () => void;
  selectParent: () => void;
  // pages
  setActivePage: (id: string) => void;
  addPage: () => void;
  clonePage: () => void;
  deletePage: () => void;
  renamePage: (name: string) => void;
  setPageSlug: (slug: string) => void;
  updatePage: (update: (page: BuilderPage) => BuilderPage) => void;
  updateDocument: (
    update: (document: BuilderDocument) => BuilderDocument,
    options?: { forceBoundary?: boolean },
  ) => void;
  // sections
  addSection: (index?: number, columns?: number) => void;
  addStarterSection: (template: StarterSectionTemplate, index?: number) => void;
  insertSections: (sections: BuilderSection[], index?: number) => void;
  organizeIntoSections: () => void;
  duplicateSection: (id: string) => void;
  removeSection: (id: string) => void;
  moveSection: (id: string, delta: number) => void;
  moveSectionTo: (id: string, index: number) => void;
  renameSection: (id: string, name: string) => void;
  setSectionSettings: (id: string, settings: Record<string, string>) => void;
  updateSection: (id: string, update: (section: BuilderSection) => BuilderSection) => void;
  setColumnCount: (sectionId: string, count: number) => void;
  moveColumn: (sectionId: string, columnId: string, delta: number) => void;
  deleteColumn: (sectionId: string, columnId: string) => void;
  // blocks
  addBlock: (type: BlockType, target?: InsertTarget) => void;
  addStarterBlocks: (template: StarterBlockTemplate, target?: InsertTarget) => void;
  insertBlocks: (blocks: BuilderBlock[], target?: InsertTarget) => void;
  duplicateBlock: (id: string) => void;
  removeBlock: (id: string) => void;
  moveBlock: (id: string, delta: -1 | 1) => void;
  moveBlockTo: (id: string, target: InsertTarget) => void;
  updateBlock: (id: string, patch: Partial<BuilderBlock>) => void;
  setBlockSettings: (id: string, settings: Record<string, string>) => void;
  toggleLock: (id: string) => void;
  /** Shows or hides a block or section at the device being edited. */
  toggleVisibility: (kind: "section" | "block", id: string) => void;
  renameLayer: (kind: "section" | "block", id: string, name: string) => void;
  // keyboard / clipboard
  copySelection: () => void;
  pasteSelection: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  moveSelection: (delta: -1 | 1) => void;
  // document
  setGlobalStyle: (key: string, raw: string) => boolean;
  resetGlobalStyles: () => void;
  setDocumentSetting: (key: string, value: string) => void;
  setSplitTest: (patch: Partial<{ enabled: boolean; control: string; variation: string }>) => void;
};

export type BuilderView = {
  document: BuilderDocument;
  pages: BuilderPage[];
  active: BuilderPage | null;
  device: Device;
  selection: BuilderSelection | null;
  selectedBlock: BuilderBlock | null;
  selectedSection: BuilderSection | null;
  selectedColumnId: string | null;
  clipboard: ClipboardPayload | null;
  hasClipboard: boolean;
};
