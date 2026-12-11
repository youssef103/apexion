import { sanitizedHtmlToText, sanitizeHtml } from "../sites/html-sanitize";

/**
 * Shared helpers for fields edited with `RichTextEditor`. A stored value is
 * either HTML written by the editor or legacy plain text from before the field
 * became rich. Nothing here trusts stored HTML: every path that returns HTML
 * goes through the allowlist sanitizer.
 */

const HTML_TAG =
  /<\/?(?:p|br|ul|ol|li|h[1-6]|strong|em|b|i|u|s|a|blockquote|div|span|hr)(?:\s[^>]*)?\/?>/i;

/** True when the value contains markup the editor or sanitizer would keep. */
export function looksLikeHtml(value: string): boolean {
  return HTML_TAG.test(value);
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escapes plain text: blank lines become paragraphs, single newlines `<br>`. */
export function plainTextToHtml(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return "";
  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeText(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Sanitizes HTML and maps "no visible content" (an empty paragraph) to "". */
export function sanitizeRichHtml(html: string): string {
  const clean = sanitizeHtml(html);
  return isRichTextEmpty(clean) ? "" : clean;
}

/**
 * Turns whatever is stored (HTML or legacy plain text) into safe HTML for the
 * editor or for display.
 */
export function richValueToHtml(stored: string | null | undefined): string {
  if (!stored) return "";
  return looksLikeHtml(stored)
    ? sanitizeRichHtml(stored)
    : plainTextToHtml(stored);
}

/** True when there is no visible text and no divider or image. */
export function isRichTextEmpty(html: string | null | undefined): boolean {
  if (!html) return true;
  if (/<(?:img|hr)\b/i.test(html)) return false;
  return richTextToPlain(html).length === 0;
}

const BLOCK_END = /<\/(?:p|div|h[1-6]|li|blockquote|pre|figcaption)>|<br\s*\/?>|<hr\s*\/?>/gi;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z]+);/g, (whole, body: string) => {
    if (body.startsWith("#")) {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/**
 * Plain text of stored rich content (for search, lists, plain-text email parts
 * and AI input). Block ends become line breaks and list items get a dash.
 * Legacy plain text is returned as is. The input is sanitized first, so a
 * script or event handler can never survive into the text.
 */
export function richTextToPlain(stored: string | null | undefined): string {
  if (!stored) return "";
  if (!looksLikeHtml(stored)) return stored.replace(/\r\n?/g, "\n").trim();
  const html = sanitizeHtml(stored)
    .replace(/<li(?:\s[^>]*)?>/gi, "- ")
    .replace(BLOCK_END, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(html)
    .replace(/[ \t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** One line, whitespace collapsed and capped, for previews and table cells. */
export function richTextPreview(
  stored: string | null | undefined,
  max = 160,
): string {
  if (!stored) return "";
  return looksLikeHtml(stored)
    ? sanitizedHtmlToText(sanitizeHtml(stored), max)
    : sanitizedHtmlToText(escapeText(stored), max);
}

/** Visible character count, ignoring markup (for counters). */
export function richTextLength(stored: string | null | undefined): number {
  return richTextToPlain(stored).length;
}
