import { buildQrMatrix, qrGeometry, qrSvgMarkup } from "./qr-matrix";
import {
  qrFileName,
  qrLogoHref,
  qrPayload,
  type QrDocument,
} from "./qr-preview-logic";

export type QrDownloadResult =
  | { ok: true; logo: "none" | "embedded" | "skipped" }
  | { ok: false; reason: "empty" | "tooLong" | "render" };

const LOGO_MAX_BYTES = 1_000_000;
const RASTER_LOGO = /^image\/(png|jpe?g|webp|gif)$/;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Inlines the logo so the file is self-contained and the canvas is not
 * tainted. Returns null when the host blocks cross-origin reads, the file is
 * large, or it is not a plain raster image.
 */
async function embedLogo(href: string): Promise<string | null> {
  try {
    const response = await fetch(href, { mode: "cors", credentials: "omit" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > LOGO_MAX_BYTES || !RASTER_LOGO.test(blob.type)) return null;
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function rasterize(svg: string, size: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = window.document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("canvas");
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 0, 0, size, size);
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("blob"))),
          "image/png",
        );
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });
}

export async function downloadQr({
  document,
  name,
  format,
  size,
}: {
  document: QrDocument;
  name: string;
  format: "png" | "svg";
  size: number;
}): Promise<QrDownloadResult> {
  const value = qrPayload(document);
  if (!value) return { ok: false, reason: "empty" };
  const logoHref = qrLogoHref(document.design);
  const built = buildQrMatrix(value, logoHref !== null);
  if (!built) return { ok: false, reason: "tooLong" };
  const geometry = qrGeometry(built, document.design);
  const embedded = logoHref ? await embedLogo(logoHref) : null;
  const svg = qrSvgMarkup(geometry, { size, logoHref: embedded });
  const logo = !logoHref ? "none" : embedded ? "embedded" : "skipped";
  try {
    if (format === "svg") {
      save(new Blob([svg], { type: "image/svg+xml" }), qrFileName(name, "svg"));
    } else {
      save(await rasterize(svg, size), qrFileName(name, "png"));
    }
  } catch {
    return { ok: false, reason: "render" };
  }
  return { ok: true, logo };
}
