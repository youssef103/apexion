import {
  MEDIA_MIME_TYPES,
  type MediaMime,
} from "@systemcraft/shared/schemas/media";

const MIME_BY_EXTENSION: Record<string, MediaMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  zip: "application/zip",
};

function allowed(value: string): value is MediaMime {
  return MEDIA_MIME_TYPES.some((type) => type === value);
}

/** Browser type when it is a real allowlisted type, otherwise the extension. */
export function mediaUploadMime(file: {
  name: string;
  type: string;
}): MediaMime | null {
  const declared = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (
    declared &&
    declared !== "application/octet-stream" &&
    allowed(declared)
  ) {
    return declared;
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const fromName = MIME_BY_EXTENSION[extension];
  if (fromName) return fromName;
  if (declared === "application/octet-stream") return declared;
  return null;
}
