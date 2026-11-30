export const TEXT_PREVIEW_MAX_BYTES = 1_000_000;

export type InlinePreview =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "markdown"
  | "text"
  | "none";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "text",
  "md",
  "markdown",
  "csv",
  "json",
  "log",
  "xml",
  "yaml",
  "yml",
]);

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** Which inline preview a stored media file can show. HTML is never previewed. */
export function inlinePreviewKind(file: {
  mime: string;
  name: string;
}): InlinePreview {
  const mime = file.mime.toLowerCase();
  const ext = extension(file.name);
  if (
    mime === "text/html" ||
    mime === "image/svg+xml" ||
    mime === "text/javascript" ||
    mime === "application/javascript" ||
    ext === "html" ||
    ext === "htm" ||
    ext === "svg" ||
    ext === "js"
  ) {
    return "none";
  }
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime === "text/markdown" || ext === "md" || ext === "markdown") {
    return "markdown";
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return "text";
  }
  return "none";
}
