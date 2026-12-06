import {
  SITE_AI_LIMITS,
  parseFaqItems,
  restoreMergeTokens,
  truncateKeepingMergeTokens,
} from "@systemcraft/shared";
import {
  isSectionMode,
  type BuilderBlock,
  type BuilderPage,
  type BuilderSection,
} from "../page-builder-blocks";
import {
  buildButtonContent,
  draftToFaq,
  isBlockLocked,
  parseButtonContent,
} from "../page-builder-content";
import type { BuilderDocument } from "../page-builder/types";
import { createRequestId, describeAiError } from "./ai-logic";

/**
 * "Translate page": a collector that lists every visible piece of text with the
 * path it came from, a batcher that respects the backend's limits, and an
 * applier that writes the answers back. Only human-readable text is ever
 * collected. Links, ids, form and timer references, image and style settings
 * are never sent and never touched. All pure.
 */

export type TranslatePath =
  /** `block.content` (heading, text, testimonial quote, popup trigger label, ...). */
  | { kind: "content"; blockId: string }
  /** A button's label; the link half of its stored `url label` is kept as is. */
  | { kind: "button"; blockId: string }
  /** One of the block settings that holds copy. */
  | { kind: "setting"; blockId: string; key: TranslatableSetting }
  /** A FAQ question (`part: "question"`) or one answer line (`part: index`). */
  | { kind: "faq"; blockId: string; item: number; part: "question" | number }
  | { kind: "seo"; key: "title" | "description" }
  | { kind: "sectionName"; sectionId: string };

export type TranslatableSetting = "title" | "message" | "role";

export type TranslateItem = {
  path: TranslatePath;
  /** The text exactly as stored when it was collected. */
  text: string;
  /** Single-line fields have line breaks collapsed in the answer. */
  multiline: boolean;
};

/** Block types whose `content` is copy a visitor reads. */
const CONTENT_TYPES = new Set<BuilderBlock["type"]>([
  "heading",
  "text",
  "testimonial",
  "popup",
  "form",
  "image",
  "logos",
  "countdown",
]);

/** Multi-line copy; everything else is one line. */
const MULTILINE_TYPES = new Set<BuilderBlock["type"]>(["text", "testimonial"]);

const SETTING_BY_TYPE: Partial<
  Record<BuilderBlock["type"], TranslatableSetting[]>
> = {
  popup: ["title", "message"],
  testimonial: ["role"],
};

const MULTILINE_SETTINGS = new Set<TranslatableSetting>(["message"]);

export type CollectOptions = {
  includeSectionNames?: boolean;
  /** Locked blocks are skipped unless this is set (SEO context reads them too). */
  includeLocked?: boolean;
};

export type CollectResult = {
  items: TranslateItem[];
  /** Texts the backend would reject for length; they stay untouched. */
  tooLong: number;
};

function pageBlocks(
  page: BuilderPage,
): { section: BuilderSection | null; block: BuilderBlock }[] {
  if (!isSectionMode(page))
    return page.blocks.map((block) => ({ section: null, block }));
  return page.sections!.flatMap((section) =>
    section.columns.flatMap((column) =>
      column.blocks.map((block) => ({ section, block })),
    ),
  );
}

/** Lists the translatable text of a page in reading order. Locked blocks are skipped. */
export function collectTranslatable(
  page: BuilderPage,
  options: CollectOptions = {},
): CollectResult {
  const items: TranslateItem[] = [];
  let tooLong = 0;
  const push = (item: TranslateItem) => {
    if (item.text.trim().length === 0) return;
    if (item.text.length > SITE_AI_LIMITS.translateItemChars) {
      tooLong += 1;
      return;
    }
    items.push(item);
  };

  if (options.includeSectionNames && isSectionMode(page)) {
    for (const section of page.sections!) {
      push({
        path: { kind: "sectionName", sectionId: section.id },
        text: section.name,
        multiline: false,
      });
    }
  }

  for (const { block } of pageBlocks(page)) {
    if (!options.includeLocked && isBlockLocked(block)) continue;
    const blockId = block.id;
    if (block.type === "button") {
      push({
        path: { kind: "button", blockId },
        text: parseButtonContent(block.content).label,
        multiline: false,
      });
      continue;
    }
    if (block.type === "faq") {
      parseFaqItems(block.content).forEach((entry, item) => {
        push({
          path: { kind: "faq", blockId, item, part: "question" },
          text: entry.question,
          multiline: false,
        });
        entry.answer.forEach((line, index) =>
          push({
            path: { kind: "faq", blockId, item, part: index },
            text: line,
            multiline: false,
          }),
        );
      });
      continue;
    }
    if (CONTENT_TYPES.has(block.type)) {
      push({
        path: { kind: "content", blockId },
        text: block.content,
        multiline: MULTILINE_TYPES.has(block.type),
      });
    }
    for (const key of SETTING_BY_TYPE[block.type] ?? []) {
      push({
        path: { kind: "setting", blockId, key },
        text: block.settings[key] ?? "",
        multiline: MULTILINE_SETTINGS.has(key),
      });
    }
  }
  for (const key of ["title", "description"] as const) {
    push({
      path: { kind: "seo", key },
      text: page.seo[key],
      multiline: false,
    });
  }
  return { items, tooLong };
}

// ---------------------------------------------------------------------------
// Batching

export const TRANSLATE_LIMITS = {
  items: SITE_AI_LIMITS.translateItems,
  chars: SITE_AI_LIMITS.translateTotalChars,
} as const;

/** Groups text indices in order so each group stays within the per-request limits. */
export function planBatches(
  texts: readonly string[],
  limits: { items: number; chars: number } = TRANSLATE_LIMITS,
): number[][] {
  const batches: number[][] = [];
  let current: number[] = [];
  let chars = 0;
  texts.forEach((text, index) => {
    const full =
      current.length >= limits.items ||
      (current.length > 0 && chars + text.length > limits.chars);
    if (full) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(index);
    chars += text.length;
  });
  if (current.length > 0) batches.push(current);
  return batches;
}

export type TranslateBatch = {
  requestId: string;
  indices: number[];
  texts: string[];
  /** Filled once the batch succeeded, so a retry skips it and is never charged twice. */
  result: string[] | null;
};

export function createTranslatePlan(
  texts: readonly string[],
  makeId: () => string = createRequestId,
  limits: { items: number; chars: number } = TRANSLATE_LIMITS,
): TranslateBatch[] {
  return planBatches(texts, limits).map((indices) => ({
    requestId: makeId(),
    indices,
    texts: indices.map((index) => texts[index]!),
    result: null,
  }));
}

export type TranslateRunResult =
  | { ok: true; batches: TranslateBatch[] }
  | { ok: false; error: unknown; batches: TranslateBatch[] };

/**
 * Runs the batches one after another. Finished batches are kept so a retry only
 * redoes the failed one, reusing its request id (a new id after
 * `duplicate_request`). Nothing is applied by this function: the caller applies
 * the answers only when every batch succeeded.
 */
export async function runTranslatePlan(
  plan: readonly TranslateBatch[],
  call: (batch: { requestId: string; texts: string[] }) => Promise<string[]>,
  options: {
    onProgress?: (done: number, total: number) => void;
    isCancelled?: () => boolean;
    makeId?: () => string;
  } = {},
): Promise<TranslateRunResult> {
  const makeId = options.makeId ?? createRequestId;
  const batches = plan.map((batch) => ({ ...batch }));
  options.onProgress?.(
    batches.filter((batch) => batch.result).length,
    batches.length,
  );
  for (const batch of batches) {
    if (batch.result) continue;
    if (options.isCancelled?.())
      return { ok: false, error: { code: "CANCELLED" }, batches };
    try {
      const texts = await call({
        requestId: batch.requestId,
        texts: batch.texts,
      });
      if (!Array.isArray(texts) || texts.length !== batch.texts.length) {
        throw { code: "SITE_AI_FAILED", data: { reason: "invalid_output" } };
      }
      batch.result = texts;
      options.onProgress?.(
        batches.filter((entry) => entry.result).length,
        batches.length,
      );
    } catch (error) {
      if (describeAiError(error).freshId) batch.requestId = makeId();
      return { ok: false, error, batches };
    }
  }
  return { ok: true, batches };
}

/** The answers in the order of the original texts, or null while a batch is missing. */
export function assembleTranslations(
  batches: readonly TranslateBatch[],
  total: number,
): string[] | null {
  const out = new Array<string>(total);
  for (const batch of batches) {
    if (!batch.result) return null;
    batch.indices.forEach((index, position) => {
      out[index] = batch.result![position]!;
    });
  }
  return out.every((value) => typeof value === "string") ? out : null;
}

// ---------------------------------------------------------------------------
// Applying

function oneLine(value: string): string {
  return value
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const CONTENT_MAX = 20_000;
const SECTION_NAME_MAX = 120;
const SEO_TITLE_MAX = 160;
const SEO_DESCRIPTION_MAX = 320;

/**
 * The answer to store, or "" when it must not be applied. Merge fields
 * (`{{contact.first_name}}`) have to come back as they went out: a mangled one
 * is put back, and an answer that dropped or invented one is refused, so a
 * personalization token is never translated or lost.
 */
function normalize(item: TranslateItem, answer: string): string {
  const restored = restoreMergeTokens(item.text, answer);
  if (restored === null) return "";
  const text = item.multiline ? restored.trim() : oneLine(restored);
  return truncateKeepingMergeTokens(
    text,
    item.path.kind === "sectionName"
      ? SECTION_NAME_MAX
      : item.path.kind === "seo"
        ? item.path.key === "title"
          ? SEO_TITLE_MAX
          : SEO_DESCRIPTION_MAX
        : CONTENT_MAX,
  );
}

export type ApplyTranslationsResult = {
  page: BuilderPage;
  applied: number;
  /** Pieces left alone because they changed after the preview, or the answer was empty. */
  skipped: number;
};

function applyToBlock(
  block: BuilderBlock,
  pieces: { item: TranslateItem; answer: string }[],
  counters: { applied: number; skipped: number },
): BuilderBlock {
  let content = block.content;
  let settings = block.settings;
  const faqPieces: { item: TranslateItem; answer: string }[] = [];
  for (const piece of pieces) {
    const { path, text } = piece.item;
    const answer = normalize(piece.item, piece.answer);
    if (path.kind === "faq") {
      faqPieces.push({ item: piece.item, answer });
      continue;
    }
    const current =
      path.kind === "button"
        ? parseButtonContent(content).label
        : path.kind === "setting"
          ? (settings[path.key] ?? "")
          : content;
    if (!answer || current !== text) {
      counters.skipped += 1;
      continue;
    }
    if (path.kind === "button") {
      content = buildButtonContent(parseButtonContent(content).url, answer);
    } else if (path.kind === "setting") {
      settings = { ...settings, [path.key]: answer };
    } else if (path.kind === "content") {
      content = answer;
    }
    counters.applied += 1;
  }
  if (faqPieces.length > 0) {
    const entries = parseFaqItems(content).map((entry) => ({
      question: entry.question,
      answer: [...entry.answer],
    }));
    let changed = false;
    for (const { item, answer } of faqPieces) {
      const path = item.path;
      if (path.kind !== "faq") continue;
      const entry = entries[path.item];
      const current = entry
        ? path.part === "question"
          ? entry.question
          : entry.answer[path.part]
        : undefined;
      if (!entry || !answer || current !== item.text) {
        counters.skipped += 1;
        continue;
      }
      if (path.part === "question") entry.question = answer;
      else entry.answer[path.part] = answer;
      changed = true;
      counters.applied += 1;
    }
    if (changed) {
      content = draftToFaq(
        entries.map((entry) => ({
          question: entry.question,
          answer: entry.answer.join("\n"),
        })),
      );
    }
  }
  if (content === block.content && settings === block.settings) return block;
  return { ...block, content, settings };
}

/**
 * Writes the translated text into a page and returns the new page (one value, so
 * the caller can commit it with a single `updatePage`). `translated[i]` answers
 * `items[i]`. A piece whose stored text no longer matches what was collected is
 * skipped rather than overwritten.
 */
export function applyTranslations(
  page: BuilderPage,
  items: readonly TranslateItem[],
  translated: readonly string[],
): ApplyTranslationsResult {
  const counters = { applied: 0, skipped: 0 };
  const byBlock = new Map<string, { item: TranslateItem; answer: string }[]>();
  const bySection = new Map<string, { item: TranslateItem; answer: string }>();
  const bySeo = new Map<"title" | "description", { item: TranslateItem; answer: string }>();
  items.forEach((item, index) => {
    const answer = translated[index];
    if (typeof answer !== "string") {
      counters.skipped += 1;
      return;
    }
    if (item.path.kind === "sectionName") {
      bySection.set(item.path.sectionId, { item, answer });
      return;
    }
    if (item.path.kind === "seo") {
      bySeo.set(item.path.key, { item, answer });
      return;
    }
    const list = byBlock.get(item.path.blockId) ?? [];
    list.push({ item, answer });
    byBlock.set(item.path.blockId, list);
  });

  const mapBlocks = (blocks: BuilderBlock[]): BuilderBlock[] => {
    let changed = false;
    const next = blocks.map((block) => {
      const pieces = byBlock.get(block.id);
      if (!pieces) return block;
      const updated = applyToBlock(block, pieces, counters);
      if (updated !== block) changed = true;
      return updated;
    });
    return changed ? next : blocks;
  };

  let next: BuilderPage = page;
  if (isSectionMode(page)) {
    next = {
      ...page,
      sections: page.sections!.map((section) => {
        let name = section.name;
        const rename = bySection.get(section.id);
        if (rename) {
          const answer = normalize(rename.item, rename.answer);
          if (answer && section.name === rename.item.text) {
            name = answer;
            counters.applied += 1;
          } else {
            counters.skipped += 1;
          }
        }
        return {
          ...section,
          name,
          columns: section.columns.map((column) => ({
            ...column,
            blocks: mapBlocks(column.blocks),
          })),
        };
      }),
    };
  } else {
    next = { ...page, blocks: mapBlocks(page.blocks) };
  }
  if (bySeo.size > 0) {
    const seo = { ...next.seo };
    let changed = false;
    for (const [key, { item, answer: rawAnswer }] of bySeo) {
      const answer = normalize(item, rawAnswer);
      if (!answer || seo[key] !== item.text) {
        counters.skipped += 1;
        continue;
      }
      seo[key] = answer;
      changed = true;
      counters.applied += 1;
    }
    if (changed) next = { ...next, seo };
  }
  return { page: next, applied: counters.applied, skipped: counters.skipped };
}

export function applyTranslationsToDocument(
  document: BuilderDocument,
  pageId: string,
  items: readonly TranslateItem[],
  translated: readonly string[],
  targetLanguage: string,
): BuilderDocument {
  const pages = document.kind === "funnels" ? document.steps : document.pages;
  const page = pages.find((candidate) => candidate.id === pageId);
  if (!page) return document;
  const result = applyTranslations(page, items, translated);
  const nextPages = pages.map((candidate) =>
    candidate.id === pageId ? result.page : candidate,
  );
  const settings = { ...document.settings, "global.lang": targetLanguage };
  return document.kind === "funnels"
    ? { ...document, steps: nextPages, settings }
    : { ...document, pages: nextPages, settings };
}

export function translateItemCount(items: readonly TranslateItem[]): {
  items: number;
  chars: number;
} {
  return {
    items: items.length,
    chars: items.reduce((sum, item) => sum + item.text.length, 0),
  };
}
