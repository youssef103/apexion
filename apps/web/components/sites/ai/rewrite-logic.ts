import {
  SITE_AI_LIMITS,
  restoreMergeTokens,
  truncateKeepingMergeTokens,
  type SiteAiTextBlockType,
} from "@systemcraft/shared";
import type { BuilderBlock } from "../page-builder-blocks";
import {
  buildButtonContent,
  draftToFaq,
  faqToDraft,
  isBlockLocked,
  parseButtonContent,
} from "../page-builder-content";

/**
 * Data transforms for "Improve with AI". The model works on plain text; these
 * functions decide what is sent for each block type and how its answer is folded
 * back into the stored `content`, so structure (a button's link, the FAQ blank
 * line format) survives a rewrite. All pure.
 */

const REWRITABLE: readonly SiteAiTextBlockType[] = [
  "heading",
  "text",
  "button",
  "testimonial",
  "faq",
];

export function isRewritableType(type: string): type is SiteAiTextBlockType {
  return (REWRITABLE as readonly string[]).includes(type);
}

/** Longest content the schema stores for a block. */
const BLOCK_CONTENT_MAX = 20_000;

export type RewriteRequest = { blockType: SiteAiTextBlockType; text: string };

export type RewriteBlocked = "unsupported" | "locked" | "empty" | "tooLong";

/** The text for an `aiRewrite` call, or the reason this block cannot be rewritten. */
export function rewriteRequestFor(
  block: Pick<BuilderBlock, "type" | "content" | "settings">,
):
  | { ok: true; request: RewriteRequest }
  | { ok: false; reason: RewriteBlocked } {
  if (!isRewritableType(block.type))
    return { ok: false, reason: "unsupported" };
  if (isBlockLocked(block as BuilderBlock))
    return { ok: false, reason: "locked" };
  // The stored "https://url label" goes out whole: the backend keeps the owner's link.
  const text = block.content;
  const hasText =
    block.type === "button"
      ? parseButtonContent(text).label.trim().length > 0
      : text.trim().length > 0;
  if (!hasText) return { ok: false, reason: "empty" };
  if (text.length > SITE_AI_LIMITS.rewriteText)
    return { ok: false, reason: "tooLong" };
  return { ok: true, request: { blockType: block.type, text } };
}

/** The part of a block's content a person reads, shown as before and after. */
export function rewriteDisplayText(type: string, content: string): string {
  return type === "button" ? parseButtonContent(content).label : content;
}

function oneLine(value: string): string {
  return value
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/**
 * Turns the model's answer into the block content to store. Returns null when
 * the answer holds nothing usable, so the caller can refuse to apply it.
 * - heading: one line.
 * - button: only the label comes from the model; the original link is kept.
 * - faq: round-tripped through the editor's own parser so the format is valid.
 * - testimonial and text: the text as is (blank lines kept).
 */
export function applyRewrite(
  block: Pick<BuilderBlock, "type" | "content">,
  rawAnswer: string,
): string | null {
  // Merge fields must survive a rewrite: a mangled one is put back, and an
  // answer that dropped or invented one is refused.
  const answer = restoreMergeTokens(block.content, rawAnswer);
  if (answer === null) return null;
  const cut = (text: string, max: number) =>
    truncateKeepingMergeTokens(text, max);
  switch (block.type) {
    case "heading": {
      const text = oneLine(answer);
      return text ? cut(text, BLOCK_CONTENT_MAX) : null;
    }
    case "button": {
      const label = oneLine(parseButtonContent(answer.trim()).label);
      if (!label) return null;
      const { url } = parseButtonContent(block.content);
      return buildButtonContent(url, cut(label, SITE_AI_LIMITS.buttonText));
    }
    case "faq": {
      const next = draftToFaq(faqToDraft(answer.trim()));
      return next ? cut(next, BLOCK_CONTENT_MAX) : null;
    }
    case "text":
    case "testimonial": {
      const text = answer.trim();
      return text ? cut(text, BLOCK_CONTENT_MAX) : null;
    }
    default:
      return null;
  }
}

/** The single `updateBlock` patch for an accepted rewrite (one undo step), or null. */
export function rewritePatch(
  block: Pick<BuilderBlock, "type" | "content">,
  answer: string,
): Pick<BuilderBlock, "content"> | null {
  const content = applyRewrite(block, answer);
  if (content === null || content === block.content) return null;
  return { content };
}

// ---------------------------------------------------------------------------
// Request details

/** Appended to the owner's instruction so a rewrite never switches language. */
export const KEEP_LANGUAGE_NOTE = "Keep the original language.";
export const INSTRUCTION_USER_MAX =
  SITE_AI_LIMITS.instruction - KEEP_LANGUAGE_NOTE.length - 2;

/** The instruction sent to `aiRewrite`: the owner's words plus the keep-language note (<= 300). */
export function buildRewriteInstruction(userInstruction: string): string {
  const base = userInstruction
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, INSTRUCTION_USER_MAX);
  if (!base) return KEEP_LANGUAGE_NOTE;
  return `${base}${/[.!?]$/.test(base) ? "" : "."} ${KEEP_LANGUAGE_NOTE}`;
}

/** Arabic script text is sent as `ar`; everything else as `en` (the note above keeps the language). */
export function rewriteLocaleFor(text: string): "ar" | "en" {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return "en";
  const arabic = letters.filter((char) =>
    /\p{Script=Arabic}/u.test(char),
  ).length;
  return arabic / letters.length > 0.4 ? "ar" : "en";
}
