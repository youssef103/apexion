import {
  findMalformedMergeTokens,
  findMergeTokensInUrlOrigin,
  parseFaqItems,
  parseMergeTokens,
  resolveMergeTokens,
  type MergeContact,
  type MergeCustomField,
  type MergeCustomValue,
  type MergeToken,
} from "@systemcraft/shared";

/**
 * Merge fields in page-builder blocks, resolved the same way everywhere: the
 * publisher, the draft preview and the builder canvas all go through
 * `createSiteMerger`, so what the canvas shows is what the page publishes.
 *
 * A published page is static and public, so a visitor is anonymous:
 * - `{{custom_values.*}}` resolve to the workspace's value at publish time.
 * - `{{contact.*}}` and `{{custom_fields.*}}` cannot be known, so they become
 *   their `| fallback`, or nothing. The raw token never reaches the page.
 * - Unknown tokens (a typo, a deleted value) stay exactly as written.
 *
 * Only the fields listed here are ever resolved. Style settings, ids and other
 * settings are never touched, so a value can not reach CSS or an attribute the
 * renderer does not expect. Every URL is resolved in `url` mode (values are
 * percent-encoded) and the renderers validate it again after resolution.
 *
 * Pure and dependency free (no server-only code) so the canvas can use it.
 */

export type MergeBlockLike = {
  type: string;
  content: string;
  settings: Record<string, string>;
};

export type SiteMergeSource = {
  /** A sample contact for previews. Omit (or null) for a visitor: the published view. */
  contact?: MergeContact | null;
  customFields?: readonly MergeCustomField[];
  customValues?: readonly MergeCustomValue[];
};

export type SiteMerger = {
  /** True when there is no contact: tokens that need one resolve to their fallback. */
  readonly visitor: boolean;
  /** Plain text, single line. The caller escapes it for HTML. */
  text(value: string): string;
  /** A URL with every value percent-encoded; `null` when it must not be used as a link. */
  url(value: string): string | null;
  /** The block with every mergeable field resolved (the same object when nothing changed). */
  block<T extends MergeBlockLike>(block: T): T;
};

/** Text settings that reach the page as text, per block type. */
const TEXT_SETTINGS: Readonly<Record<string, readonly string[]>> = {
  popup: ["title", "message"],
  testimonial: ["author", "role"],
};

/** Settings that are a URL, per block type. */
const URL_SETTINGS: Readonly<Record<string, readonly string[]>> = {
  image: ["url"],
  video: ["url"],
  testimonial: ["avatar"],
};

const NO_MERGE_TYPES = new Set(["spacer", "divider"]);

// ---------------------------------------------------------------------------
// Token-aware splitting: a token with a fallback contains spaces, so the
// "first whitespace" splits used by button and logo lines must skip tokens.

const MASK_OPEN = "";
const MASK_CLOSE = "";

function mask(value: string): { masked: string; restore: (v: string) => string } {
  const tokens = parseMergeTokens(value);
  if (tokens.length === 0) return { masked: value, restore: (v) => v };
  let masked = "";
  let last = 0;
  tokens.forEach((token, index) => {
    masked += value.slice(last, token.start) + MASK_OPEN + index + MASK_CLOSE;
    last = token.end;
  });
  masked += value.slice(last);
  return {
    masked,
    restore: (v) =>
      v.replace(
        new RegExp(`${MASK_OPEN}(\\d+)${MASK_CLOSE}`, "g"),
        (whole, index: string) => tokens[Number(index)]?.raw ?? whole,
      ),
  };
}

/** A button's content is `https://url Label`; a token may sit in either part. */
export function splitButtonContent(
  content: string,
): { url: string; label: string } | null {
  const { masked, restore } = mask(content);
  const match = /^(https?:\/\/\S+)\s+(.*)$/.exec(masked);
  return match ? { url: restore(match[1]!), label: restore(match[2]!) } : null;
}

/** `parseButtonContent` that keeps `{{token | fallback}}` in the link whole. */
export function parseButtonContentWithTokens(content: string): {
  url: string;
  label: string;
} {
  return splitButtonContent(content) ?? { url: "", label: content };
}

/** Removes whitespace from a typed URL without squeezing the spaces inside a token. */
export function stripUrlWhitespace(url: string): string {
  const { masked, restore } = mask(url);
  return restore(masked.replace(/\s+/g, ""));
}

/** `buildButtonContent` that does not squeeze the spaces inside a token. */
export function buildButtonContentWithTokens(
  url: string,
  label: string,
): string {
  const clean = stripUrlWhitespace(url);
  return clean ? `${clean} ${label}` : label;
}

/**
 * The URL with every token replaced by one safe character, so a validator can
 * judge the fixed part of the address: `https://x.com/{{custom_values.id}}`
 * checks as `https://x.com/x`, while a token that starts the value checks as
 * `x`, which is not an address.
 */
export function urlWithTokensAsText(url: string): string {
  const tokens = parseMergeTokens(url);
  if (tokens.length === 0) return url;
  let out = "";
  let last = 0;
  for (const token of tokens) {
    out += url.slice(last, token.start) + "x";
    last = token.end;
  }
  return out + url.slice(last);
}

/** One logo line: a url, optionally followed by whitespace and alt text. */
export function splitLogoLine(line: string): { url: string; alt: string } {
  const { masked, restore } = mask(line.trim());
  const space = masked.search(/\s/);
  if (space === -1) return { url: restore(masked), alt: "" };
  return {
    url: restore(masked.slice(0, space)),
    alt: restore(masked.slice(space + 1).trim()),
  };
}

// ---------------------------------------------------------------------------
// The fields of a block that can carry tokens

export type MergeField = { value: string; kind: "text" | "url" };

/** Every string of a block that merge resolution reads, tagged text or url. */
export function mergeFieldsOf(block: MergeBlockLike): MergeField[] {
  if (NO_MERGE_TYPES.has(block.type)) return [];
  const fields: MergeField[] = [];
  const text = (value: string | undefined) => {
    if (value) fields.push({ value, kind: "text" });
  };
  const url = (value: string | undefined) => {
    if (value) fields.push({ value, kind: "url" });
  };
  if (block.type === "button") {
    const parts = splitButtonContent(block.content);
    if (parts) {
      url(parts.url);
      text(parts.label);
    } else text(block.content);
  } else {
    text(block.content);
  }
  for (const key of TEXT_SETTINGS[block.type] ?? []) text(block.settings[key]);
  for (const key of URL_SETTINGS[block.type] ?? []) url(block.settings[key]);
  if (block.type === "logos") {
    for (const line of (block.settings["urls"] ?? "").split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = splitLogoLine(line);
      url(parts.url);
      text(parts.alt);
    }
  }
  return fields;
}

/** Tokens a visitor can not fill in (`contact.*`, `custom_fields.*`) in a block. */
export function visitorTokensOf(block: MergeBlockLike): MergeToken[] {
  return mergeFieldsOf(block)
    .flatMap((field) => parseMergeTokens(field.value))
    .filter(
      (token) =>
        token.namespace === "contact" || token.namespace === "custom_fields",
    );
}

/** How a block's visitor-only tokens will publish: fallback text, or empty. */
export function visitorOutcome(
  block: MergeBlockLike,
): "none" | "fallback" | "empty" {
  const tokens = visitorTokensOf(block);
  if (tokens.length === 0) return "none";
  return tokens.some((token) => token.fallback === null) ? "empty" : "fallback";
}

// ---------------------------------------------------------------------------
// The merger

export function createSiteMerger(source: SiteMergeSource = {}): SiteMerger {
  const contact = source.contact ?? null;
  const customValues = source.customValues ?? [];
  const knownFields = source.customFields ?? [];
  const knownSlugs = new Set(knownFields.map((field) => field.slug));

  /**
   * A `custom_fields` token that names no known field would stay as written.
   * For a visitor (and in previews) it must resolve to its fallback instead, so
   * every referenced slug is treated as a field without a value. The checklist
   * flags the ones that do not exist.
   */
  function fieldsFor(value: string): readonly MergeCustomField[] {
    const extra: MergeCustomField[] = [];
    const seen = new Set(knownSlugs);
    for (const token of parseMergeTokens(value)) {
      if (token.namespace !== "custom_fields" || seen.has(token.key)) continue;
      seen.add(token.key);
      extra.push({
        id: `unresolved:${token.key}`,
        slug: token.key,
        name: token.key,
      });
    }
    return extra.length ? [...knownFields, ...extra] : knownFields;
  }

  const merger: SiteMerger = {
    visitor: contact === null,
    text(value) {
      if (!value.includes("{{")) return value;
      return resolveMergeTokens(value, {
        contact,
        customFields: fieldsFor(value),
        customValues,
        mode: "text",
        onMissing: "fallback",
        singleLine: true,
      });
    },
    url(value) {
      if (!value.includes("{{")) return value;
      // A token in the scheme or host would let data choose where a link goes;
      // a malformed token would leave braces in the address.
      if (
        findMergeTokensInUrlOrigin(value).length > 0 ||
        findMalformedMergeTokens(value).length > 0
      ) {
        return null;
      }
      const resolved = resolveMergeTokens(value, {
        contact,
        customFields: fieldsFor(value),
        customValues,
        mode: "url",
        onMissing: "fallback",
        singleLine: true,
      });
      // An unknown token stays as written: not a usable address.
      return resolved.includes("{{") ? null : resolved;
    },
    block<T extends MergeBlockLike>(block: T): T {
      if (NO_MERGE_TYPES.has(block.type)) return block;
      let changed = false;
      let content = block.content;
      const settings = { ...block.settings };

      if (block.type === "button") content = mergeButton(block.content);
      else if (block.type === "faq") content = mergeFaq(block.content);
      else content = merger.text(block.content);
      if (content !== block.content) changed = true;

      for (const key of TEXT_SETTINGS[block.type] ?? []) {
        const value = settings[key];
        if (value === undefined) continue;
        const next = merger.text(value);
        if (next !== value) {
          settings[key] = next;
          changed = true;
        }
      }
      for (const key of URL_SETTINGS[block.type] ?? []) {
        const value = settings[key];
        if (value === undefined) continue;
        const next = merger.url(value) ?? "";
        if (next !== value) {
          settings[key] = next;
          changed = true;
        }
      }
      if (block.type === "logos" && settings["urls"] !== undefined) {
        const next = mergeLogoLines(settings["urls"]);
        if (next !== settings["urls"]) {
          settings["urls"] = next;
          changed = true;
        }
      }
      return changed ? { ...block, content, settings } : block;
    },
  };

  function mergeButton(content: string): string {
    if (!content.includes("{{")) return content;
    const parts = splitButtonContent(content);
    if (!parts) return merger.text(content);
    const label = merger.text(parts.label);
    if (!parts.url.includes("{{")) return `${parts.url} ${label}`;
    const url = merger.url(parts.url);
    // A link that can not be built safely becomes a plain, unlinked label.
    return url === null ? label : `${url} ${label}`;
  }

  function mergeFaq(content: string): string {
    if (!content.includes("{{")) return content;
    return parseFaqItems(content)
      .map((item) => ({
        question: merger.text(item.question).trim(),
        answer: item.answer.map((line) => merger.text(line).trim()),
      }))
      .filter((item) => item.question !== "")
      .map((item) => [item.question, ...item.answer.filter(Boolean)].join("\n"))
      .join("\n\n");
  }

  function mergeLogoLines(urls: string): string {
    if (!urls.includes("{{")) return urls;
    const out: string[] = [];
    for (const line of urls.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = splitLogoLine(line);
      const url = merger.url(parts.url);
      if (url === null) continue;
      const alt = merger.text(parts.alt).trim();
      out.push(alt ? `${url} ${alt}` : url);
    }
    return out.join("\n");
  }

  return merger;
}
