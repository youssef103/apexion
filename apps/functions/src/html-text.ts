import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { normalizeWhitespace } from "./parse.ts";

/**
 * Turns a fetched web page into plain text for the knowledge base. The page's
 * markup, scripts and styles are never treated as content: only text nodes
 * outside of script-like elements survive, as untrusted agent input.
 */

export class EmptyPageError extends Error {
  constructor() {
    super("That page has no readable text.");
    this.name = "EmptyPageError";
  }
}

/** Elements whose entire subtree carries no readable content. */
const SKIPPED_ELEMENTS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "math",
  "iframe",
  "canvas",
  "head",
]);

/** Elements after which a line break reads naturally. */
const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "br",
  "caption",
  "center",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "tbody",
  "tfoot",
  "thead",
  "td",
  "th",
  "tr",
  "ul",
]);

type Node = DefaultTreeAdapterTypes.Node;

function collectText(node: Node, chunks: string[]): void {
  const parent = node as DefaultTreeAdapterTypes.ParentNode;
  if (!("childNodes" in parent) || !parent.childNodes) return;
  for (const child of parent.childNodes) {
    if (child.nodeName === "#text" && "value" in child) {
      chunks.push(child.value);
      continue;
    }
    if (child.nodeName === "#comment" || child.nodeName === "#documentType") {
      continue;
    }
    if (!("tagName" in child)) continue;
    const element = child as DefaultTreeAdapterTypes.Element;
    if (SKIPPED_ELEMENTS.has(element.tagName)) continue;
    collectText(element, chunks);
    if (BLOCK_ELEMENTS.has(element.tagName)) chunks.push("\n");
  }
}

/**
 * The page's readable text, whitespace normalized. Throws `EmptyPageError`
 * when nothing readable remains.
 */
export function extractPageText(html: string): string {
  const document = parse(html);
  const chunks: string[] = [];
  collectText(document, chunks);
  const text = normalizeWhitespace(chunks.join(""));
  if (text.length === 0) throw new EmptyPageError();
  return text;
}

/** Decodes fetched page bytes, honoring the response's charset when valid. */
export function decodeHtml(
  bytes: Uint8Array,
  contentType: string | null,
): string {
  const charset = /charset=["']?([\w-]+)/i
    .exec(contentType ?? "")
    ?.at(1)
    ?.toLowerCase();
  let label = "utf-8";
  if (charset) {
    try {
      new TextDecoder(charset);
      label = charset;
    } catch {
      label = "utf-8";
    }
  }
  return new TextDecoder(label).decode(bytes).replace(/^\uFEFF/, "");
}
