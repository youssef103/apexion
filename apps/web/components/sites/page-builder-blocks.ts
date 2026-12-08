import type { SiteBlock, SitePage } from "@systemcraft/shared";

export type BuilderBlock = SiteBlock;
export type BuilderColumn = { id: string; blocks: BuilderBlock[] };
export type BuilderSection = {
  id: string;
  name: string;
  columns: BuilderColumn[];
  settings?: Record<string, string>;
};
export type BuilderPage = SitePage & { sections?: BuilderSection[] };
export type BlockType = BuilderBlock["type"];

export type BlockLocation = {
  sectionId: string | null;
  columnId: string | null;
  index: number;
  blocks: BuilderBlock[];
};

export type StarterBlockTemplate = {
  id: string;
  quickAdd?: boolean;
  blocks: {
    type: BlockType;
    contentKey: string;
    settings?: Record<string, string>;
  }[];
};

export type StarterSectionTemplate = {
  id: string;
  columns: string[][];
};

const MAX_COLUMNS = 4;
const createId = () => crypto.randomUUID();

export const PAGE_BUILDER_BLOCK_TYPES = [
  "heading",
  "text",
  "button",
  "image",
  "form",
  "video",
  "divider",
  "spacer",
  "countdown",
  "popup",
  "testimonial",
  "faq",
  "logos",
  "booking",
] as const;

export const PAGE_BUILDER_STARTER_BLOCKS: StarterBlockTemplate[] = [
  {
    id: "headline",
    blocks: [
      {
        type: "heading",
        contentKey: "builder.starterBlock.headline.content.0",
      },
      { type: "text", contentKey: "builder.starterBlock.headline.content.1" },
    ],
  },
  {
    id: "imageText",
    blocks: [
      { type: "image", contentKey: "builder.starterBlock.imageText.content.0" },
      { type: "text", contentKey: "builder.starterBlock.imageText.content.1" },
    ],
  },
  {
    id: "callToAction",
    blocks: [
      {
        type: "heading",
        contentKey: "builder.starterBlock.callToAction.content.0",
      },
      {
        type: "text",
        contentKey: "builder.starterBlock.callToAction.content.1",
      },
      {
        type: "button",
        contentKey: "builder.starterBlock.callToAction.content.2",
      },
    ],
  },
  {
    id: "form",
    blocks: [
      { type: "form", contentKey: "builder.starterBlock.form.content.0" },
    ],
  },
  {
    id: "feature",
    quickAdd: false,
    blocks: [
      { type: "heading", contentKey: "builder.starterBlock.feature.content.0" },
      { type: "text", contentKey: "builder.starterBlock.feature.content.1" },
    ],
  },
  {
    id: "featureTwo",
    quickAdd: false,
    blocks: [
      {
        type: "heading",
        contentKey: "builder.starterBlock.featureTwo.content.0",
      },
      { type: "text", contentKey: "builder.starterBlock.featureTwo.content.1" },
    ],
  },
  {
    id: "featureThree",
    quickAdd: false,
    blocks: [
      {
        type: "heading",
        contentKey: "builder.starterBlock.featureThree.content.0",
      },
      {
        type: "text",
        contentKey: "builder.starterBlock.featureThree.content.1",
      },
    ],
  },
];

export const PAGE_BUILDER_STARTER_SECTIONS: StarterSectionTemplate[] = [
  { id: "hero", columns: [["headline"]] },
  { id: "twoColumns", columns: [["feature"], ["featureTwo"]] },
  {
    id: "features",
    columns: [["feature"], ["featureTwo"], ["featureThree"]],
  },
  { id: "callToAction", columns: [["callToAction"]] },
];

export function isSectionMode(page: BuilderPage): boolean {
  return Array.isArray(page.sections) && page.sections.length > 0;
}

export function countBlocks(page: BuilderPage): number {
  if (!isSectionMode(page)) return page.blocks.length;
  return page.sections!.reduce(
    (total, section) =>
      total +
      section.columns.reduce((sum, column) => sum + column.blocks.length, 0),
    0,
  );
}

export function findBlockLocation(
  page: BuilderPage,
  blockId: string,
): BlockLocation | null {
  const flatIndex = page.blocks.findIndex((block) => block.id === blockId);
  if (flatIndex >= 0) {
    return {
      sectionId: null,
      columnId: null,
      index: flatIndex,
      blocks: page.blocks,
    };
  }
  if (!isSectionMode(page)) return null;
  for (const section of page.sections!) {
    for (const column of section.columns) {
      const index = column.blocks.findIndex((block) => block.id === blockId);
      if (index >= 0) {
        return {
          sectionId: section.id,
          columnId: column.id,
          index,
          blocks: column.blocks,
        };
      }
    }
  }
  return null;
}

export function normalizeSections(
  sections: BuilderSection[] | undefined,
  fallbackName = "Section 1",
  id: () => string = createId,
): BuilderSection[] {
  if (!Array.isArray(sections) || sections.length === 0) {
    return [
      {
        id: id(),
        name: fallbackName,
        settings: {},
        columns: [{ id: id(), blocks: [] }],
      },
    ];
  }
  return sections.map((section, index) => {
    const columns = Array.isArray(section.columns) ? section.columns : [];
    const kept = columns.slice(0, MAX_COLUMNS).map((column) => ({
      id: column.id || id(),
      blocks: Array.isArray(column.blocks) ? [...column.blocks] : [],
    }));
    while (kept.length < 1) kept.push({ id: id(), blocks: [] });
    return {
      id: section.id || id(),
      name: section.name || `${fallbackName} ${index + 1}`,
      columns: kept,
      settings: { ...section.settings },
    };
  });
}

export function blocksToSections(
  blocks: BuilderBlock[],
  sectionName: string,
  id: () => string = createId,
): BuilderSection[] {
  return [
    {
      id: id(),
      name: sectionName,
      settings: {},
      columns: [
        {
          id: id(),
          blocks: blocks.map((block) => ({
            ...block,
            settings: { ...block.settings },
          })),
        },
      ],
    },
  ];
}

export function setColumnCount(
  section: BuilderSection,
  count: number,
  id: () => string = createId,
): BuilderSection {
  const next = normalizeSections([section], section.name, id)[0]!;
  const target = Math.max(1, Math.min(MAX_COLUMNS, Math.trunc(count)));
  if (next.columns.length === target) return next;
  if (next.columns.length < target) {
    const columns = [...next.columns];
    while (columns.length < target) columns.push({ id: id(), blocks: [] });
    return { ...next, columns };
  }
  const columns = next.columns
    .slice(0, target)
    .map((column) => ({ ...column }));
  const moved = next.columns.slice(target).flatMap((column) => column.blocks);
  const last = columns[target - 1]!;
  columns[target - 1] = { ...last, blocks: [...last.blocks, ...moved] };
  return { ...next, columns };
}

export function moveBlockInSections(
  sections: BuilderSection[],
  blockId: string,
  target: { sectionId: string; columnId: string; index?: number },
): BuilderSection[] {
  let sourceSection = -1;
  let sourceColumn = -1;
  let sourceIndex = -1;
  sections.forEach((section, sectionIndex) => {
    section.columns.forEach((column, columnIndex) => {
      const index = column.blocks.findIndex((block) => block.id === blockId);
      if (index >= 0) {
        sourceSection = sectionIndex;
        sourceColumn = columnIndex;
        sourceIndex = index;
      }
    });
  });
  const targetSection = sections.findIndex(
    (section) => section.id === target.sectionId,
  );
  if (sourceSection < 0 || targetSection < 0) return sections;
  const targetColumn = sections[targetSection]!.columns.findIndex(
    (column) => column.id === target.columnId,
  );
  if (targetColumn < 0) return sections;

  const next = sections.map((section) => ({
    ...section,
    columns: section.columns.map((column) => ({
      ...column,
      blocks: [...column.blocks],
    })),
  }));
  const [block] = next[sourceSection]!.columns[sourceColumn]!.blocks.splice(
    sourceIndex,
    1,
  );
  if (!block) return sections;
  const destination = next[targetSection]!.columns[targetColumn]!;
  const index = target.index ?? -1;
  if (index < 0) destination.blocks.push(block);
  else
    destination.blocks.splice(
      Math.min(index, destination.blocks.length),
      0,
      block,
    );
  return next;
}

/**
 * Applies `fn` to the flat block list and to every column's block list. Lists
 * `fn` returns unchanged (same reference) keep their parent objects, so React
 * memoization downstream only sees the touched section and column change.
 */
export function mapPageBlocks(
  page: BuilderPage,
  fn: (blocks: BuilderBlock[]) => BuilderBlock[],
): BuilderPage {
  const blocks = fn(page.blocks);
  let changed = blocks !== page.blocks;
  let sections = page.sections;
  if (isSectionMode(page)) {
    sections = page.sections!.map((section) => {
      let sectionChanged = false;
      const columns = section.columns.map((column) => {
        const next = fn(column.blocks);
        if (next === column.blocks) return column;
        sectionChanged = true;
        return { ...column, blocks: next };
      });
      if (!sectionChanged) return section;
      changed = true;
      return { ...section, columns };
    });
  }
  return changed
    ? { ...page, blocks, ...(sections ? { sections } : {}) }
    : page;
}

export function updateBlockInPage(
  page: BuilderPage,
  blockId: string,
  patch: Partial<BuilderBlock>,
): BuilderPage {
  return mapPageBlocks(page, (blocks) =>
    blocks.some((block) => block.id === blockId)
      ? blocks.map((block) =>
          block.id === blockId ? { ...block, ...patch } : block,
        )
      : blocks,
  );
}

export function removeBlockFromPage(
  page: BuilderPage,
  blockId: string,
): BuilderPage {
  return mapPageBlocks(page, (blocks) =>
    blocks.some((block) => block.id === blockId)
      ? blocks.filter((block) => block.id !== blockId)
      : blocks,
  );
}

export function removeSectionFromPage(
  page: BuilderPage,
  sectionId: string,
  id: () => string = createId,
): BuilderPage {
  if (!isSectionMode(page)) return page;
  const sections = normalizeSections(page.sections);
  const removed = sections.find((section) => section.id === sectionId);
  if (!removed) return page;
  const remaining = sections.filter((section) => section.id !== sectionId);
  const removedBlockIds = new Set(
    removed.columns.flatMap((column) => column.blocks.map((block) => block.id)),
  );
  const blocks = page.blocks.filter((block) => !removedBlockIds.has(block.id));
  if (remaining.length === 0) {
    return {
      ...page,
      blocks,
      sections: [
        {
          id: id(),
          name: removed.name,
          settings: { ...removed.settings },
          columns: [{ id: id(), blocks: [] }],
        },
      ],
    };
  }
  return { ...page, blocks, sections: remaining };
}

export function removeColumnFromSection(
  section: BuilderSection,
  columnId: string,
): BuilderSection {
  if (section.columns.length <= 1) return section;
  const index = section.columns.findIndex((column) => column.id === columnId);
  if (index < 0) return section;
  const blocks = section.columns[index]!.blocks;
  const target = index === 0 ? 1 : index - 1;
  return {
    ...section,
    columns: section.columns
      .filter((column) => column.id !== columnId)
      .map((column, columnIndex) =>
        columnIndex === target - (index === 0 ? 1 : 0)
          ? { ...column, blocks: [...column.blocks, ...blocks] }
          : column,
      ),
  };
}

export function cloneBlockWithNewId(
  block: BuilderBlock,
  id: () => string,
): BuilderBlock {
  return { ...block, id: id(), settings: { ...block.settings } };
}

/** Insert a copy of a block right after the original; returns the new id. */
export function duplicateBlockInPage(
  page: BuilderPage,
  blockId: string,
  id: () => string = createId,
): { page: BuilderPage; blockId: string | null } {
  let created: string | null = null;
  const expand = (blocks: BuilderBlock[]) =>
    blocks.flatMap((block) => {
      if (block.id !== blockId || created) return [block];
      const copy = cloneBlockWithNewId(block, id);
      created = copy.id;
      return [block, copy];
    });
  const next: BuilderPage = isSectionMode(page)
    ? {
        ...page,
        sections: page.sections!.map((section) => ({
          ...section,
          columns: section.columns.map((column) => ({
            ...column,
            blocks: expand(column.blocks),
          })),
        })),
      }
    : { ...page, blocks: expand(page.blocks) };
  return { page: created ? next : page, blockId: created };
}

/** Insert a deep copy of a section right after the original. */
export function duplicateSectionInPage(
  page: BuilderPage,
  sectionId: string,
  copyName: (name: string) => string,
  id: () => string = createId,
): { page: BuilderPage; sectionId: string | null } {
  if (!isSectionMode(page)) return { page, sectionId: null };
  const index = page.sections!.findIndex((section) => section.id === sectionId);
  if (index < 0) return { page, sectionId: null };
  const source = page.sections![index]!;
  const copy: BuilderSection = {
    id: id(),
    name: copyName(source.name),
    settings: { ...source.settings },
    columns: source.columns.map((column) => ({
      id: id(),
      blocks: column.blocks.map((block) => cloneBlockWithNewId(block, id)),
    })),
  };
  const sections = [...page.sections!];
  sections.splice(index + 1, 0, copy);
  return { page: { ...page, sections }, sectionId: copy.id };
}

export function withoutStepLink(
  settings: Record<string, string>,
): Record<string, string> {
  const next = { ...settings };
  delete next.stepId;
  return next;
}

export function setStepLink(block: BuilderBlock, stepId: string): BuilderBlock {
  return {
    ...block,
    settings: stepId
      ? { ...block.settings, stepId }
      : withoutStepLink(block.settings),
  };
}

export function clearStepReferences(
  page: BuilderPage,
  stepId: string,
): BuilderPage {
  return mapPageBlocks(page, (blocks) =>
    blocks.some((block) => block.settings.stepId === stepId)
      ? blocks.map((block) =>
          block.settings.stepId === stepId ? setStepLink(block, "") : block,
        )
      : blocks,
  );
}

export function clonePageWithNewIds(
  page: BuilderPage,
  id: () => string = createId,
): BuilderPage {
  const cloneBlock = (block: BuilderBlock) => ({
    ...setStepLink(
      block,
      block.settings.stepId === page.id ? "" : block.settings.stepId,
    ),
    id: id(),
    settings: { ...block.settings },
  });
  return {
    ...page,
    id: id(),
    blocks: page.blocks.map(cloneBlock),
    ...(isSectionMode(page)
      ? {
          sections: page.sections!.map((section) => ({
            ...section,
            id: id(),
            columns: section.columns.map((column) => ({
              ...column,
              id: id(),
              blocks: column.blocks.map(cloneBlock),
            })),
          })),
        }
      : {}),
  };
}

export function createStarterBlocks(
  template: StarterBlockTemplate,
  translate: (key: string) => string,
  id: () => string = createId,
): BuilderBlock[] {
  return template.blocks.map((block) => ({
    id: id(),
    type: block.type,
    content: translate(block.contentKey),
    settings: { ...block.settings },
  }));
}

export function createStarterSection(
  template: StarterSectionTemplate,
  translate: (key: string) => string,
  name: string,
  id: () => string = createId,
): BuilderSection {
  const columns = template.columns.map((blockIds) => ({
    id: id(),
    blocks: blockIds.flatMap((blockId) => {
      const blockTemplate = PAGE_BUILDER_STARTER_BLOCKS.find(
        (candidate) => candidate.id === blockId,
      );
      return blockTemplate
        ? createStarterBlocks(blockTemplate, translate, id)
        : [];
    }),
  }));
  return {
    id: id(),
    name,
    settings: {},
    columns: columns.length > 0 ? columns : [{ id: id(), blocks: [] }],
  };
}
