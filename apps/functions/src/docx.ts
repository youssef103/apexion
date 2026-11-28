import JSZip from "jszip";
import mammoth from "mammoth";
import type { Readable } from "node:stream";

/**
 * Bounded DOCX intake. The ZIP is preflighted from its central directory
 * before anything decompresses: entry count, declared per-entry and total
 * uncompressed sizes, and entry paths are checked first; XML parts are then
 * streamed (never fully buffered) under their declared sizes while scanning
 * for DTD/ENTITY declarations; the raw text Mammoth produces is capped. Only
 * `extractRawText` is used — a DOCX is never converted to or rendered as
 * HTML, and every piece of the extracted text is untrusted agent input.
 */

export const DOCX_MAX_ENTRIES = 1_000;
/** The same hard ceiling as knowledge sources (PRD L-3, workspace max). */
const DOCX_MAX_ENTRY_BYTES = 20 * 1024 * 1024;
const DOCX_MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const DOCX_MAX_TEXT_CHARS = 5_000_000;

export const DOCX_REASONS = {
  damaged: "This Word file looks damaged and couldn't be read.",
  tooManyEntries: "This Word file has too many parts to read safely.",
  tooLarge: "This Word file expands to more than 20 MB. Use a smaller file.",
  unsafePath: "This Word file contains unsafe file paths.",
  markup: "This Word file contains markup that can't be read safely.",
  tooMuchText: "This Word file has too much text. Use a smaller file.",
} as const;

export type DocxParseResult =
  { kind: "ok"; text: string } | { kind: "error"; reason: string };

type ZipEntryData = { uncompressedSize: number };

/** The uncompressed size the central directory declares for the entry. */
function declaredUncompressedSize(entry: JSZip.JSZipObject): number | null {
  const size = (entry as unknown as { _data?: ZipEntryData })._data
    ?.uncompressedSize;
  return typeof size === "number" && Number.isFinite(size) && size >= 0
    ? size
    : null;
}

function hasUnsafePath(entry: JSZip.JSZipObject): boolean {
  for (const name of [entry.name, entry.unsafeOriginalName]) {
    if (!name) continue;
    if (name.startsWith("/") || name.includes("\\") || name.includes("..")) {
      return true;
    }
  }
  return false;
}

const MARKUP_PATTERN = /<!doctype|<!entity/i;

/**
 * Streams one XML part while counting real bytes against its declared size
 * (a lie means the archive is hostile) and the total cap, scanning for DTD
 * and ENTITY declarations regardless of the part's UTF-8/UTF-16 encoding
 * (ASCII tokens are matched after NUL-byte normalization). Returns a failure
 * reason, or `null` when clean.
 */
async function scanXmlEntry(
  entry: JSZip.JSZipObject,
  declaredBytes: number,
): Promise<string | null> {
  return new Promise((resolve) => {
    let stream: Readable;
    try {
      stream = entry.nodeStream("nodebuffer") as unknown as Readable;
    } catch {
      resolve(DOCX_REASONS.damaged);
      return;
    }
    let settled = false;
    let total = 0;
    let tail = "";
    const fail = (reason: string): void => {
      if (settled) return;
      settled = true;
      stream.destroy();
      resolve(reason);
    };
    stream.on("data", (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > declaredBytes || total > DOCX_MAX_TOTAL_BYTES) {
        fail(DOCX_REASONS.tooLarge);
        return;
      }
      // Encoding-independent ASCII scan: UTF-16/UTF-32 XML interleaves NUL
      // bytes between the ASCII markup, so stripping them before matching
      // keeps DOCTYPE/ENTITY declarations from evading the pattern. The tail
      // carries enough stripped text across chunks for a split token.
      const text = (tail + chunk.toString("latin1")).replace(/\0/g, "");
      if (MARKUP_PATTERN.test(text)) {
        fail(DOCX_REASONS.markup);
        return;
      }
      tail = text.slice(-16);
    });
    stream.on("end", () => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    });
    stream.on("error", () => fail(DOCX_REASONS.damaged));
  });
}

/** Preflight the ZIP central directory; returns the first failure reason. */
function preflightDocxEntries(
  entries: readonly JSZip.JSZipObject[],
): string | null {
  if (entries.length > DOCX_MAX_ENTRIES) return DOCX_REASONS.tooManyEntries;
  let declaredTotal = 0;
  for (const entry of entries) {
    if (hasUnsafePath(entry)) return DOCX_REASONS.unsafePath;
    const declared = declaredUncompressedSize(entry);
    if (declared === null || declared > DOCX_MAX_ENTRY_BYTES) {
      return DOCX_REASONS.tooLarge;
    }
    declaredTotal += declared;
    if (declaredTotal > DOCX_MAX_TOTAL_BYTES) return DOCX_REASONS.tooLarge;
  }
  return null;
}

export async function parseDocx(bytes: Uint8Array): Promise<DocxParseResult> {
  let zip: JSZip;
  try {
    // Lazy: only the central directory is read here, nothing decompresses.
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return { kind: "error", reason: DOCX_REASONS.damaged };
  }
  const fileEntries = Object.values(zip.files).filter((entry) => !entry.dir);
  const preflightReason = preflightDocxEntries(fileEntries);
  if (preflightReason) return { kind: "error", reason: preflightReason };
  for (const entry of fileEntries) {
    if (!/\.(xml|rels)$/i.test(entry.name)) continue;
    const declared = declaredUncompressedSize(entry) ?? DOCX_MAX_TOTAL_BYTES;
    const reason = await scanXmlEntry(entry, declared);
    if (reason) return { kind: "error", reason };
  }
  let text: string;
  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    text = result.value;
  } catch {
    return { kind: "error", reason: DOCX_REASONS.damaged };
  }
  if (text.length > DOCX_MAX_TEXT_CHARS) {
    return { kind: "error", reason: DOCX_REASONS.tooMuchText };
  }
  return { kind: "ok", text };
}
