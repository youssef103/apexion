import {
  FAQ_MAX_ITEMS,
  LOGOS_MAX,
  parseFaqItems,
  sanitizeSiteUrl,
} from "@systemcraft/shared";
import type { BlockType, BuilderBlock } from "./page-builder-blocks";

/**
 * Content transforms for the structured block editors (button, FAQ, logos) and
 * default content for new blocks. Everything is pure so the inspector's list
 * editors can be tested without React.
 */

// ---------------------------------------------------------------------------
// Button: content is `https://url Label`, the format the publisher parses.
// ---------------------------------------------------------------------------

export function parseButtonContent(content: string): { url: string; label: string } {
  const match = /^(https?:\/\/\S+)\s+(.*)$/.exec(content);
  return match ? { url: match[1]!, label: match[2]! } : { url: "", label: content };
}

export function buildButtonContent(url: string, label: string): string {
  const cleanUrl = url.replace(/\s+/g, "");
  return cleanUrl ? `${cleanUrl} ${label}` : label;
}

// ---------------------------------------------------------------------------
// Generic list helpers
// ---------------------------------------------------------------------------

export function moveListItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}

export function removeListItem<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, position) => position !== index);
}

export function updateListItem<T>(items: readonly T[], index: number, patch: Partial<T>): T[] {
  return items.map((item, position) => (position === index ? { ...item, ...patch } : item));
}

// ---------------------------------------------------------------------------
// FAQ: items are separated by a blank line; the first line is the question.
// ---------------------------------------------------------------------------

export type FaqDraftItem = { question: string; answer: string };

export function faqToDraft(content: string): FaqDraftItem[] {
  return parseFaqItems(content).map((item) => ({
    question: item.question,
    answer: item.answer.join("\n"),
  }));
}

/**
 * Serializes the editor rows back to block content. A question is one line and
 * an answer's blank lines are dropped, because a blank line would start a new
 * item. Rows with no question and no answer are omitted.
 */
export function draftToFaq(items: readonly FaqDraftItem[]): string {
  return items
    .slice(0, FAQ_MAX_ITEMS)
    .map((item) => {
      const question = item.question.replace(/\s*[\r\n]+\s*/g, " ").trim();
      const answer = item.answer
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      return [question, ...answer].filter((line, index) => index > 0 || line).join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

export function canAddFaqItem(items: readonly FaqDraftItem[]): boolean {
  return items.length < FAQ_MAX_ITEMS;
}

// ---------------------------------------------------------------------------
// Logos: one per line, `url` optionally followed by alt text. Max 8.
// ---------------------------------------------------------------------------

export type LogoDraftItem = { url: string; alt: string };

/** Unlike the publisher's parser this keeps lines with unsafe urls, so the editor can flag them. */
export function logosToDraft(urls: string): LogoDraftItem[] {
  const out: LogoDraftItem[] = [];
  for (const line of urls.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const space = trimmed.search(/\s/);
    out.push({
      url: space === -1 ? trimmed : trimmed.slice(0, space),
      alt: space === -1 ? "" : trimmed.slice(space + 1).trim(),
    });
    if (out.length >= LOGOS_MAX) break;
  }
  return out;
}

export function draftToLogos(items: readonly LogoDraftItem[]): string {
  return items
    .slice(0, LOGOS_MAX)
    .map((item) => {
      const url = item.url.replace(/\s+/g, "");
      const alt = item.alt.replace(/\s+/g, " ").trim().slice(0, 120);
      return url ? (alt ? `${url} ${alt}` : url) : "";
    })
    .filter(Boolean)
    .join("\n");
}

export function isLogoUrlValid(url: string): boolean {
  return sanitizeSiteUrl(url) !== null;
}

export function canAddLogo(items: readonly LogoDraftItem[]): boolean {
  return items.length < LOGOS_MAX;
}

// ---------------------------------------------------------------------------
// Default content for new blocks
// ---------------------------------------------------------------------------

/** Block types the builder offers; a missing label falls back to the type. */
export const NEW_BLOCK_TYPES: readonly BlockType[] = [
  "testimonial",
  "faq",
  "logos",
];

export type BlockSeedTranslate = (key: string) => string;

/**
 * Starting content and settings for a block just added from the palette. Text
 * comes from i18n so the sample reads in the editor's language.
 */
export function blockSeed(
  type: BlockType,
  translate: BlockSeedTranslate,
): { content: string; settings: Record<string, string> } {
  switch (type) {
    case "heading":
      return { content: translate("builder.starterBlock.headline.content.0"), settings: {} };
    case "text":
      return { content: translate("builder.starterBlock.headline.content.1"), settings: {} };
    case "button":
      return {
        content: translate("builder.starterBlock.callToAction.content.2"),
        settings: {},
      };
    case "popup":
      return { content: translate("builder.popupDefault"), settings: {} };
    case "testimonial":
      return {
        content: translate("builder.blocks2.testimonial.quote"),
        settings: {
          author: translate("builder.blocks2.testimonial.author"),
          role: translate("builder.blocks2.testimonial.role"),
        },
      };
    case "faq":
      return {
        content: draftToFaq([
          {
            question: translate("builder.blocks2.faq.question1"),
            answer: translate("builder.blocks2.faq.answer1"),
          },
          {
            question: translate("builder.blocks2.faq.question2"),
            answer: translate("builder.blocks2.faq.answer2"),
          },
        ]),
        settings: {},
      };
    case "logos":
      return { content: translate("builder.blocks2.logos.caption"), settings: { urls: "" } };
    default:
      return { content: "", settings: {} };
  }
}

export function createBlock(
  type: BlockType,
  translate: BlockSeedTranslate,
  id: () => string = () => crypto.randomUUID(),
): BuilderBlock {
  const seed = blockSeed(type, translate);
  return { id: id(), type, content: seed.content, settings: seed.settings };
}

/** Name shown in the layers list: the owner's rename, else the type label. */
export function blockLayerName(block: BuilderBlock, typeLabel: string): string {
  const custom = (block.settings["layerName"] ?? "").trim();
  return custom || typeLabel;
}

export function isBlockLocked(block: BuilderBlock): boolean {
  return block.settings["locked"] === "1";
}
