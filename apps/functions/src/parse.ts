import type { SourceFileExtension } from "@systemcraft/shared/schemas/source";
import { SOURCE_FILE_TYPES } from "@systemcraft/shared/schemas/source";
import { parseDocx } from "./docx.ts";
import { extractText } from "unpdf";

/** A failure the owner should see on the source, in plain words. */
export class IngestError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.name = "IngestError";
    this.reason = reason;
  }
}

export const INGEST_REASONS = {
  unsupportedType:
    "This file type isn't supported. Use a PDF, Word, Markdown or text file.",
  typeDisabled: (type: string) =>
    `${type} files are turned off in your knowledge settings.`,
  missingFile: "The file couldn't be found. Upload it again.",
  damagedPdf: "This PDF looks damaged and couldn't be read.",
  damagedText: "This file looks damaged and couldn't be read.",
  passwordPdf:
    "This PDF is password-protected. Remove the password and upload it again.",
  noText: "No text could be found. Scanned PDFs aren't supported.",
  noPageText: "That page has no readable text.",
  noLinkUrl: "This link is missing its address.",
  unsupportedLink:
    "This link doesn't point to a supported document or web page.",
  embedding:
    "We couldn't process this source right now. Upload or save it again in a minute.",
  generic:
    "Something went wrong while processing this source. Upload or save it again.",
} as const;

/** The readable failure for a document type the workspace turned off. */
export function typeDisabledReason(extension: SourceFileExtension): string {
  const names = {
    ".pdf": "PDF",
    ".docx": "Word",
    ".md": "Markdown",
    ".txt": "text",
  } as const;
  return INGEST_REASONS.typeDisabled(names[extension]);
}

/** A readable size failure for the workspace's own limit. */
export function tooLargeReason(maxBytes: number, subject: string): string {
  return `This ${subject} is larger than ${Math.ceil(
    maxBytes / (1024 * 1024),
  )} MB. Use a smaller one.`;
}

export function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v\u00a0\u2000-\u200b\u3000]+/g, " ")
    .replace(/ {2,}/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function parsePdf(bytes: Uint8Array): Promise<string> {
  try {
    const { text } = await extractText(bytes, { mergePages: true });
    return text;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "PasswordException") {
      throw new IngestError(INGEST_REASONS.passwordPdf);
    }
    throw new IngestError(INGEST_REASONS.damagedPdf);
  }
}

async function parseDocxFile(bytes: Uint8Array): Promise<string> {
  // The bounded preflight and raw-text extraction live in `docx.ts`.
  const result = await parseDocx(bytes);
  if (result.kind === "error") throw new IngestError(result.reason);
  return result.text;
}

function decodeUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("\u0000")) {
    throw new IngestError(INGEST_REASONS.damagedText);
  }
  return text.replace(/^\uFEFF/, "");
}

/**
 * The source-file extension for a response's document content type, or `null`
 * when the response isn't a supported document (a web page, for instance).
 */
export function documentExtensionForContentType(
  contentType: string | null,
): SourceFileExtension | null {
  const type = contentType?.split(";")[0]?.trim().toLowerCase();
  if (!type) return null;
  const entry = Object.entries(SOURCE_FILE_TYPES).find(
    ([, mimeType]) => mimeType === type,
  );
  return (entry?.[0] as SourceFileExtension | undefined) ?? null;
}

/** The file's text, whitespace normalized. Throws `IngestError`. */
export async function parseFile(
  extension: SourceFileExtension,
  bytes: Uint8Array,
): Promise<string> {
  let raw: string;
  switch (extension) {
    case ".pdf":
      raw = await parsePdf(bytes);
      break;
    case ".docx":
      raw = await parseDocxFile(bytes);
      break;
    case ".md":
    case ".txt":
      raw = decodeUtf8(bytes);
      break;
    default: {
      const unreachable: never = extension;
      void unreachable;
      throw new IngestError(INGEST_REASONS.unsupportedType);
    }
  }
  const text = normalizeWhitespace(raw);
  if (text.length === 0) throw new IngestError(INGEST_REASONS.noText);
  return text;
}
