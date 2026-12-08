import {
  createSiteTemplateSchema,
  reidSiteTemplatePagePayload,
  reidSiteTemplateSection,
  SITE_TEMPLATE_LIMITS,
  siteTemplatePayloadWithinLimit,
  type SiteBlock,
  type SiteTemplatePagePayload,
  type SiteTemplateSection,
} from "@systemcraft/shared";

/**
 * Pure logic behind the templates feature: what travels with a saved template,
 * where an inserted template lands, and how a page template is applied.
 */

type Section = SiteTemplateSection;
type PageLike = {
  blocks: SiteBlock[];
  sections?: Section[] | undefined;
};

// ---------------------------------------------------------------------------
// Workspace-specific references

/** Settings that point at something only this workspace or document owns. */
export const WORKSPACE_REFERENCE_KEYS = {
  formId: "form",
  timerId: "timer",
  stepId: "stepLink",
  widgetId: "booking",
} as const;

export type StrippedReference =
  (typeof WORKSPACE_REFERENCE_KEYS)[keyof typeof WORKSPACE_REFERENCE_KEYS];

export type StripReport = Record<StrippedReference, number>;

export const EMPTY_STRIP_REPORT: StripReport = {
  form: 0,
  timer: 0,
  stepLink: 0,
  booking: 0,
};

export function stripTotal(report: StripReport): number {
  return report.form + report.timer + report.stepLink + report.booking;
}

function stripBlock(block: SiteBlock, report: StripReport): SiteBlock {
  let settings: Record<string, string> | null = null;
  for (const [key, kind] of Object.entries(WORKSPACE_REFERENCE_KEYS)) {
    if (block.settings[key]) {
      settings ??= { ...block.settings };
      delete settings[key];
      report[kind] += 1;
    }
  }
  return settings ? { ...block, settings } : block;
}

function stripSection(section: Section, report: StripReport): Section {
  return {
    ...section,
    columns: section.columns.map((column) => ({
      ...column,
      blocks: column.blocks.map((block) => stripBlock(block, report)),
    })),
  };
}

/**
 * A copy of a section without form ids, timer ids and funnel step links, which
 * point at things that do not exist in the workspace the template is used in.
 * Uploaded media addresses are kept on purpose.
 */
export function stripSectionReferences(section: Section): {
  section: Section;
  report: StripReport;
} {
  const report = { ...EMPTY_STRIP_REPORT };
  return { section: stripSection(section, report), report };
}

/** The page's saved layout (sections win over a stale flat list) without workspace references. */
export function pagePayloadFromPage(page: PageLike): {
  payload: SiteTemplatePagePayload;
  report: StripReport;
} {
  const report = { ...EMPTY_STRIP_REPORT };
  const hasSections = Array.isArray(page.sections) && page.sections.length > 0;
  const payload: SiteTemplatePagePayload = hasSections
    ? {
        blocks: [],
        sections: page.sections!.map((section) =>
          stripSection(section, report),
        ),
      }
    : { blocks: page.blocks.map((block) => stripBlock(block, report)) };
  return { payload, report };
}

/** Counts the blocks of a payload (for "n elements" hints). */
export function payloadBlockCount(payload: SiteTemplatePagePayload): number {
  const inSections = (payload.sections ?? []).reduce(
    (total, section) =>
      total +
      section.columns.reduce((sum, column) => sum + column.blocks.length, 0),
    0,
  );
  return inSections > 0 ? inSections : payload.blocks.length;
}

export type SaveProblem = "tooLarge" | "invalid";

/** Validates what would be sent to `createTemplate`, so the dialog can say why it can't save. */
export function checkTemplateInput(
  input: Parameters<typeof createSiteTemplateSchema.safeParse>[0],
): SaveProblem | null {
  const payload = (input as { payload?: unknown }).payload;
  if (!siteTemplatePayloadWithinLimit(payload)) return "tooLarge";
  return createSiteTemplateSchema.safeParse(input).success ? null : "invalid";
}

export const TEMPLATE_NAME_MAX = SITE_TEMPLATE_LIMITS.maxNameLength;

// ---------------------------------------------------------------------------
// Insert position

type SelectionLike =
  | { kind: "block"; id: string }
  | { kind: "section"; id: string }
  | { kind: "column"; sectionId: string; id: string }
  | null
  | undefined;

/**
 * Where an inserted section lands: right after the section that holds the
 * selection, otherwise at the end (`undefined`).
 */
export function sectionInsertIndex(
  page: PageLike | null,
  selection: SelectionLike,
): number | undefined {
  if (!page?.sections?.length || !selection) return undefined;
  const sections = page.sections;
  let index = -1;
  if (selection.kind === "section") {
    index = sections.findIndex((section) => section.id === selection.id);
  } else if (selection.kind === "column") {
    index = sections.findIndex((section) => section.id === selection.sectionId);
  } else {
    index = sections.findIndex((section) =>
      section.columns.some((column) =>
        column.blocks.some((block) => block.id === selection.id),
      ),
    );
  }
  return index < 0 ? undefined : index + 1;
}

// ---------------------------------------------------------------------------
// Applying a page template

/** True when the page has nothing in it a replace would lose. */
export function isPageEmpty(page: PageLike | null): boolean {
  if (!page) return true;
  const sectionBlocks = (page.sections ?? []).reduce(
    (total, section) =>
      total +
      section.columns.reduce((sum, column) => sum + column.blocks.length, 0),
    0,
  );
  return sectionBlocks === 0 && page.blocks.length === 0;
}

/** A page with its content swapped for the payload's (identity, SEO and legacy content stay). */
export function replacePageContent<T extends PageLike>(
  page: T,
  payload: SiteTemplatePagePayload,
): T {
  const next: T = { ...page, blocks: payload.blocks };
  if (payload.sections && payload.sections.length > 0) {
    next.sections = payload.sections;
  } else {
    delete next.sections;
  }
  return next;
}

/**
 * The payload as sections, ready for `insertSections`. A flat-list payload
 * becomes one section so it can be appended after existing content.
 */
export function payloadAsSections(
  payload: SiteTemplatePagePayload,
  sectionName: string,
  id: () => string = () => globalThis.crypto.randomUUID(),
): Section[] {
  if (payload.sections && payload.sections.length > 0) return payload.sections;
  if (payload.blocks.length === 0) return [];
  return [
    {
      id: id(),
      name: sectionName,
      settings: {},
      columns: [{ id: id(), blocks: payload.blocks }],
    },
  ];
}

/** A copy with fresh ids, so one stored template can be inserted repeatedly. */
export function freshPayload(
  kind: "section",
  payload: Section,
  id?: () => string,
): Section;
export function freshPayload(
  kind: "page",
  payload: SiteTemplatePagePayload,
  id?: () => string,
): SiteTemplatePagePayload;
export function freshPayload(
  kind: "section" | "page",
  payload: Section | SiteTemplatePagePayload,
  id?: () => string,
): Section | SiteTemplatePagePayload {
  return kind === "section"
    ? reidSiteTemplateSection(payload as Section, id)
    : reidSiteTemplatePagePayload(payload as SiteTemplatePagePayload, id);
}

// ---------------------------------------------------------------------------
// Listing

export type TemplateFilter = {
  search: string;
  category: string | null;
};

/** Case-insensitive match on name and description. Empty search matches all. */
export function matchesSearch(
  search: string,
  ...fields: (string | null | undefined)[]
): boolean {
  const needle = search.trim().toLocaleLowerCase();
  if (!needle) return true;
  return fields.some((field) => field?.toLocaleLowerCase().includes(needle));
}

/** Share of the per-workspace cap in use, 0 to 1. */
export function limitFraction(total: number, limit: number): number {
  if (limit <= 0) return 1;
  return Math.max(0, Math.min(1, total / limit));
}
