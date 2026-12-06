import {
  CONTACT_MERGE_KEYS,
  MERGE_NAMESPACES,
  SITE_AI_LIMITS,
  neutralizeMergeTokens,
  parseMergeTokens,
  restoreMergeTokens,
  sanitizeSiteUrl,
  sanitizeStyleValue,
  siteTemplateSectionSchema,
  stripMergeTokens,
  truncateKeepingMergeTokens,
  type SiteAiTextBlockType,
  type SiteTemplateSection,
} from "@systemcraft/shared";
import * as z from "zod";

/**
 * Everything the model returns is untrusted. These helpers turn it into plain
 * text, https/root-relative URLs and validated style values, cap every length
 * and count, and re-validate the final section with the shared schema.
 */

export class SiteAiInvalidOutputError extends Error {
  constructor(detail: string) {
    super(`The model output was not usable: ${detail}`);
    this.name = "SiteAiInvalidOutputError";
  }
}

// Built from code points so the source stays free of invisible characters.
const CONTROL_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x08],
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x7f],
  // Line/paragraph separators and bidi override/isolate controls.
  [0x2028, 0x2029],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];
const CONTROL_CHARS = new RegExp(
  `[${CONTROL_RANGES.map(([from, to]) => `${String.fromCharCode(from)}-${String.fromCharCode(to)}`).join("")}]`,
  "g",
);

/**
 * Plain text only: removes script/style elements with their content, every
 * tag, stray angle brackets and control characters, then trims. Newlines are
 * kept (at most two in a row) unless `singleLine` is set.
 */
export function plainText(
  value: unknown,
  max: number,
  options: { singleLine?: boolean } = {},
): string {
  if (typeof value !== "string") return "";
  let text = value
    .replace(
      /<\s*(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      " ",
    )
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z!?][^>]*>?/g, " ")
    .replace(/[<>]/g, "")
    .replace(CONTROL_CHARS, "")
    .replace(/\r\n?/g, "\n");
  if (options.singleLine) {
    text = text.replace(/\s+/g, " ");
  } else {
    text = text
      .split("\n")
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n");
  }
  text = text.trim();
  // Merge fields (`{{contact.first_name | there}}`) pass through untouched: the
  // sanitizer only removes markup, and a cut never lands inside a token.
  return text.length > max
    ? truncateKeepingMergeTokens(text, max).trimEnd()
    : text;
}

/**
 * A button label must stay a label: the stored `url label` format would turn
 * a leading address in the label into the link target.
 */
export function buttonLabel(value: unknown): string {
  return plainText(
    typeof value === "string"
      ? value.replace(/\b(?:https?|javascript|data):\S*/gi, " ")
      : "",
    SITE_AI_LIMITS.buttonText,
    { singleLine: true },
  );
}

/** Cuts at a word boundary when one is close enough to the limit. */
export function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = truncateKeepingMergeTokens(text, max);
  const space = cut.lastIndexOf(" ");
  const result = space >= Math.floor(max * 0.6) ? cut.slice(0, space) : cut;
  return result.replace(/[\s,;:\-–—]+$/, "");
}

/** https or root-relative only, via the shared publisher rule. */
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = sanitizeSiteUrl(value);
  if (!url) return null;
  return url.startsWith("https://") ? url : null;
}

// ---------------------------------------------------------------------------
// Merge fields

/**
 * The merge field ids a generated section may use: the standard contact
 * fields plus whatever the request lists (ids or `{{...}}` tokens). Only
 * syntactically valid ids of a known namespace are kept, so the list is safe
 * to put in a prompt.
 */
export function allowedMergeTokenIds(
  requested: readonly string[] | undefined,
): Set<string> {
  const ids = new Set<string>(
    CONTACT_MERGE_KEYS.map((key) => `contact.${key}`),
  );
  for (const entry of requested ?? []) {
    const source = entry.includes("{{") ? entry : `{{${entry.trim()}}}`;
    for (const token of parseMergeTokens(source)) {
      if ((MERGE_NAMESPACES as readonly string[]).includes(token.namespace)) {
        ids.add(token.id);
      }
    }
  }
  return ids;
}

/** `{{contact.first_name}}` for each allowed id, ready for a prompt. */
export function mergeTokenList(allowed: ReadonlySet<string>): string[] {
  return [...allowed].map((id) => `{{${id}}}`);
}

// ---------------------------------------------------------------------------
// Section generation

export const AI_SECTION_BLOCK_TYPES = [
  "heading",
  "text",
  "button",
  "testimonial",
  "faq",
  "divider",
] as const;

/** What the model is asked to return. Deliberately flat and id-free. */
export const aiSectionOutputSchema = z.object({
  name: z.string(),
  background: z.string(),
  color: z.string(),
  columns: z.array(
    z.object({
      blocks: z.array(
        z.object({
          type: z.enum(AI_SECTION_BLOCK_TYPES),
          content: z.string(),
          url: z.string(),
          author: z.string(),
          role: z.string(),
          align: z.string(),
        }),
      ),
    }),
  ),
});
export type AiSectionOutput = z.infer<typeof aiSectionOutputSchema>;

type NextId = () => string;
const defaultId: NextId = () => globalThis.crypto.randomUUID();

/** FAQ content: items split by blank lines, first line is the question. */
export function sanitizeFaqContent(value: unknown, maxChars: number): string {
  const text = plainText(value, maxChars * 2);
  const items = text
    .split(/\n{2,}/)
    .map((item) => item.split("\n").filter(Boolean))
    .filter((lines) => lines.length >= 2)
    .slice(0, 8)
    .map(([question, ...answer]) => {
      const q = truncateAtWord(question!, 200);
      const a = truncateAtWord(answer.join("\n"), 600);
      return `${q}\n${a}`;
    });
  return truncateKeepingMergeTokens(items.join("\n\n"), maxChars);
}

function sanitizeBlockContent(
  type: SiteAiTextBlockType | "divider",
  block: AiSectionOutput["columns"][number]["blocks"][number],
): { content: string; settings: Record<string, string> } | null {
  const settings: Record<string, string> = {};
  const align = sanitizeStyleValue("align", block.align.trim().toLowerCase());
  if (align && type !== "divider") settings["align"] = align;

  switch (type) {
    case "divider":
      return { content: "", settings: {} };
    case "heading": {
      const content = plainText(block.content, SITE_AI_LIMITS.headingText, {
        singleLine: true,
      });
      return content ? { content, settings } : null;
    }
    case "text": {
      const content = plainText(block.content, SITE_AI_LIMITS.blockText);
      return content ? { content, settings } : null;
    }
    case "button": {
      const label = buttonLabel(block.content);
      if (!label) return null;
      const url = safeHttpsUrl(block.url);
      return { content: url ? `${url} ${label}` : label, settings };
    }
    case "testimonial": {
      const content = plainText(block.content, 500);
      if (!content) return null;
      const author = plainText(block.author, 80, { singleLine: true });
      const role = plainText(block.role, 80, { singleLine: true });
      if (author) settings["author"] = author;
      if (role) settings["role"] = role;
      return { content, settings };
    }
    case "faq": {
      const content = sanitizeFaqContent(
        block.content,
        SITE_AI_LIMITS.blockText,
      );
      return content ? { content, settings } : null;
    }
  }
}

/** Drops merge fields the model invented; allowed ones are kept as written. */
function withAllowedTokens(
  output: AiSectionOutput,
  allowed: ReadonlySet<string>,
): AiSectionOutput {
  const clean = (value: string) => neutralizeMergeTokens(value, allowed);
  return {
    ...output,
    name: clean(output.name),
    columns: output.columns.map((column) => ({
      blocks: column.blocks.map((block) => ({
        ...block,
        content: clean(block.content),
        author: clean(block.author),
        role: clean(block.role),
      })),
    })),
  };
}

/**
 * Builds a schema-valid section from untrusted model output. Throws
 * `SiteAiInvalidOutputError` when nothing usable remains.
 */
export function buildSectionFromAiOutput(
  raw: unknown,
  nextId: NextId = defaultId,
  allowedTokens: ReadonlySet<string> = allowedMergeTokenIds(undefined),
): SiteTemplateSection {
  const parsed = aiSectionOutputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteAiInvalidOutputError("wrong shape");
  const output = withAllowedTokens(parsed.data, allowedTokens);

  let remaining = SITE_AI_LIMITS.sectionBlocks;
  const columns = output.columns
    .slice(0, SITE_AI_LIMITS.sectionColumns)
    .map((column) => {
      const blocks: SiteTemplateSection["columns"][number]["blocks"] = [];
      for (const block of column.blocks) {
        if (remaining <= 0) break;
        const built = sanitizeBlockContent(block.type, block);
        if (!built) continue;
        blocks.push({
          id: nextId(),
          type: block.type,
          content: built.content,
          settings: built.settings,
        });
        remaining -= 1;
      }
      return { id: nextId(), blocks };
    })
    .filter((column) => column.blocks.length > 0);

  if (columns.length === 0) {
    throw new SiteAiInvalidOutputError("no usable blocks");
  }

  const settings: Record<string, string> = {};
  const background = sanitizeStyleValue("background", output.background.trim());
  const color = sanitizeStyleValue("color", output.color.trim());
  if (background) settings["background"] = background;
  if (color) settings["color"] = color;

  const section = {
    id: nextId(),
    name:
      plainText(output.name, SITE_AI_LIMITS.sectionName, {
        singleLine: true,
      }) || "AI section",
    columns,
    settings,
  };
  const checked = siteTemplateSectionSchema.safeParse(section);
  if (!checked.success) throw new SiteAiInvalidOutputError("schema mismatch");
  return checked.data;
}

// ---------------------------------------------------------------------------
// Rewrite

export const aiRewriteOutputSchema = z.object({ text: z.string() });

const BUTTON_CONTENT = /^(https?:\/\/\S+)\s+([\s\S]*)$/;

/** Splits a button's stored `url label` content so the model only sees the label. */
export function splitButtonContent(content: string): {
  url: string | null;
  label: string;
} {
  const match = BUTTON_CONTENT.exec(content);
  return match
    ? { url: match[1]!, label: match[2]! }
    : { url: null, label: content };
}

/** Plain text for the same block type, ready to store as block content. */
export function sanitizeRewrite(
  blockType: SiteAiTextBlockType,
  raw: unknown,
  original: { buttonUrl?: string | null; sourceText?: string } = {},
): string {
  const parsed = aiRewriteOutputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteAiInvalidOutputError("wrong shape");
  // Merge fields must come back exactly as they went in (a mangled one is put
  // back; a dropped or invented one makes the answer unusable).
  const value =
    original.sourceText === undefined
      ? parsed.data.text
      : restoreMergeTokens(original.sourceText, parsed.data.text);
  if (value === null)
    throw new SiteAiInvalidOutputError("merge fields changed");
  let text: string;
  switch (blockType) {
    case "heading":
      text = plainText(value, SITE_AI_LIMITS.headingText, { singleLine: true });
      break;
    case "button": {
      const label = buttonLabel(value);
      // The link is the owner's: it is carried over, never taken from the model.
      text =
        label && original.buttonUrl ? `${original.buttonUrl} ${label}` : label;
      break;
    }
    case "faq":
      text = sanitizeFaqContent(value, SITE_AI_LIMITS.rewriteText);
      break;
    case "testimonial":
      text = plainText(value, 1_000);
      break;
    case "text":
      text = plainText(value, SITE_AI_LIMITS.rewriteText);
      break;
  }
  if (!text) throw new SiteAiInvalidOutputError("empty rewrite");
  return text;
}

// ---------------------------------------------------------------------------
// SEO

export const aiSeoOutputSchema = z.object({
  title: z.string(),
  description: z.string(),
});

export function sanitizeSeo(raw: unknown): {
  title: string;
  description: string;
} {
  const parsed = aiSeoOutputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteAiInvalidOutputError("wrong shape");
  // A search result cannot be personalized: merge fields never belong in it.
  const title = truncateAtWord(
    plainText(stripMergeTokens(parsed.data.title), 400, { singleLine: true }),
    SITE_AI_LIMITS.seoTitle,
  );
  const description = truncateAtWord(
    plainText(stripMergeTokens(parsed.data.description), 800, {
      singleLine: true,
    }),
    SITE_AI_LIMITS.seoDescription,
  );
  if (!title || !description) throw new SiteAiInvalidOutputError("empty seo");
  return { title, description };
}

// ---------------------------------------------------------------------------
// Translate

export const aiTranslateOutputSchema = z.object({ texts: z.array(z.string()) });

/** Same length and order as the input; empty inputs stay empty. */
export function sanitizeTranslations(
  inputs: readonly string[],
  raw: unknown,
): string[] {
  const parsed = aiTranslateOutputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteAiInvalidOutputError("wrong shape");
  if (parsed.data.texts.length !== inputs.length) {
    throw new SiteAiInvalidOutputError("translation count mismatch");
  }
  return inputs.map((original, index) => {
    if (!original.trim()) return "";
    // Token names are never translated: put mangled ones back, reject the rest.
    const restored = restoreMergeTokens(
      original,
      parsed.data.texts[index] ?? "",
    );
    if (restored === null) {
      throw new SiteAiInvalidOutputError("merge fields changed");
    }
    const text = plainText(restored, SITE_AI_LIMITS.translateItemChars);
    if (!text) throw new SiteAiInvalidOutputError("empty translation");
    return text;
  });
}
