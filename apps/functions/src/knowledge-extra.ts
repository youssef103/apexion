import { parse, type DefaultTreeAdapterTypes } from "parse5";
import type { TextChunk } from "./chunk.ts";
import { EmptyPageError, extractPageText } from "./html-text.ts";

/**
 * Pure converters for the GHL-parity knowledge sources. Fetched markup and
 * uploaded tables are untrusted data: no markup is rendered, DTD/ENTITY
 * declarations are neutralized before parsing, and every output is bounded.
 */

export const HTML_TEXT_MAX_CHARS = 1_000_000;
export const SITEMAP_URL_LIMIT = 1000;
const CHARS_PER_TOKEN = 3.5;
const DEFAULT_CSV_MAX_CHARS = 2000;
const DEFAULT_CSV_ROWS_PER_CHUNK = 5;

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

/** Mirrors docx.ts's DTD hardening, but strips declarations instead of failing. */
function neutralizeMarkup(markup: string): string {
  return markup
    .replace(/\0/g, "")
    .replace(/<!DOCTYPE\b[^[]*\[[\s\S]*?\]>/gi, "")
    .replace(/<!DOCTYPE\b[^>]*>/gi, "")
    .replace(/<!ENTITY\b[^>]*>/gi, "");
}

export function encodeFaqText(question: string, answer: string): string {
  return `Q: ${question}\n\nA: ${answer}`;
}

/**
 * Readable text of an HTML fragment with the head, scripts, styles and
 * noscript content removed. Returns an empty string when nothing is readable.
 */
export function htmlToPlainText(html: string): string {
  let text: string;
  try {
    text = extractPageText(neutralizeMarkup(html));
  } catch (error) {
    if (error instanceof EmptyPageError) return "";
    throw error;
  }
  return text.slice(0, HTML_TEXT_MAX_CHARS);
}

type CsvRow = string[];

/** RFC-4180-ish rows: quoted fields, escaped quotes, CRLF and UTF-8 BOM. */
function parseCsvRows(csv: string): CsvRow[] {
  const input = csv.replace(/^\uFEFF/, "");
  const rows: CsvRow[] = [];
  let row: CsvRow = [];
  let field = "";
  let inQuotes = false;

  const endField = (): void => {
    row.push(field);
    field = "";
  };
  const endRow = (): void => {
    endField();
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else if (char === "\r") {
        if (input[i + 1] === "\n") i++;
        field += "\n";
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      endField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      endRow();
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

function serializeCsvRow(fields: readonly string[]): string {
  return fields
    .map((field) =>
      /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field,
    )
    .join(",");
}

/** Prefers a word boundary so a split row stays readable text. */
function hardSplit(text: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const space = rest.lastIndexOf(" ", max);
    const cut = space > max / 2 ? space : max;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Chunks a CSV for embedding. Every chunk repeats the header row, holds at
 * most `rowsPerChunk` rows, and never exceeds `maxChars` characters — a single
 * oversized row is split across chunks.
 */
export function csvToChunks(
  csv: string,
  maxChars: number = DEFAULT_CSV_MAX_CHARS,
  rowsPerChunk: number = DEFAULT_CSV_ROWS_PER_CHUNK,
): TextChunk[] {
  const rows = parseCsvRows(csv);
  const header = rows[0];
  if (!header) throw new Error("The CSV needs a header row.");

  const safeMax = Math.max(3, Math.floor(maxChars));
  const perChunk = Math.max(1, Math.floor(rowsPerChunk));
  const headerRoom = safeMax - 2;
  const headerLine = serializeCsvRow(header);
  const truncatedHeader =
    headerLine.length > headerRoom
      ? headerLine.slice(0, headerRoom)
      : headerLine;
  const prefix = `${truncatedHeader}\n`;
  const rowBudget = safeMax - prefix.length;

  const chunks: TextChunk[] = [];
  const emit = (text: string): void => {
    const content = text.replace(/\n+$/, "");
    if (!content) return;
    chunks.push({
      content,
      tokenCount: Math.ceil(content.length / CHARS_PER_TOKEN),
    });
  };

  let pending: string[] = [];
  let pendingLength = 0;
  const flush = (): void => {
    if (pending.length === 0) return;
    emit(prefix + pending.join("\n"));
    pending = [];
    pendingLength = 0;
  };

  for (const row of rows.slice(1)) {
    const line = serializeCsvRow(row);
    if (line.length > rowBudget) {
      flush();
      for (const piece of hardSplit(line, rowBudget)) emit(prefix + piece);
      continue;
    }
    if (
      pending.length >= perChunk ||
      (pending.length > 0 && pendingLength + 1 + line.length > rowBudget)
    ) {
      flush();
    }
    pending.push(line);
    pendingLength += line.length + (pending.length > 1 ? 1 : 0);
  }
  flush();
  return chunks;
}

function collectLocs(
  node: Node,
  currentTag: string | null,
  out: string[],
): void {
  const parent = node as DefaultTreeAdapterTypes.ParentNode;
  if (!("childNodes" in parent) || !parent.childNodes) return;
  for (const child of parent.childNodes) {
    if (child.nodeName === "#text" || child.nodeName === "#comment") continue;
    const tag = "tagName" in child ? (child as Element).tagName : null;
    if (tag === "loc" && (currentTag === "url" || currentTag === "sitemap")) {
      const text: string[] = [];
      const gather = (inner: Node): void => {
        const p = inner as DefaultTreeAdapterTypes.ParentNode;
        if (!("childNodes" in p) || !p.childNodes) return;
        for (const c of p.childNodes) {
          if (c.nodeName === "#text" && "value" in c) text.push(c.value);
          else gather(c);
        }
      };
      gather(child);
      const url = text.join("").trim();
      if (url) out.push(url);
    }
    collectLocs(child, tag, out);
  }
}

/** URLs from both sitemap `<urlset>` and sitemap-index `<sitemapindex>` files. */
export function discoveredUrlsFromSitemap(xml: string): string[] {
  const found: string[] = [];
  collectLocs(parse(neutralizeMarkup(xml)), null, found);
  return [...new Set(found)].slice(0, SITEMAP_URL_LIMIT);
}
