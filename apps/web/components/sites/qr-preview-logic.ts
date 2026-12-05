import type { SiteDocument } from "@systemcraft/shared";

export type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;
export type QrDesign = QrDocument["design"];
export type QrShape = QrDesign["shape"];

export const QR_MAX_PAYLOAD_BYTES = 2300;
export const QR_MIN_CONTRAST = 3;

export function qrPayload(document: QrDocument): string {
  switch (document.type) {
    case "call":
      return `tel:${document.value}`;
    case "sms":
      return `sms:${document.value}`;
    case "email":
      return `mailto:${document.value}`;
    default:
      return document.value;
  }
}

export function qrPayloadSize(document: QrDocument): number {
  return new TextEncoder().encode(qrPayload(document)).length;
}

export function isPayloadTooLong(document: QrDocument): boolean {
  return qrPayloadSize(document) > QR_MAX_PAYLOAD_BYTES;
}

type Rgb = { r: number; g: number; b: number };

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
};

function parseHex(value: string): Rgb | null {
  const trimmed = value.trim().toLowerCase();
  const resolved = NAMED_COLORS[trimmed] ?? trimmed;
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(resolved);
  if (!match) return null;
  const digits =
    match[1]!.length === 3
      ? match[1]!
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1]!;
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(first: string, second: string): number | null {
  const left = parseHex(first);
  const right = parseHex(second);
  if (!left || !right) return null;
  const lighter = Math.max(relativeLuminance(left), relativeLuminance(right));
  const darker = Math.min(relativeLuminance(left), relativeLuminance(right));
  return (lighter + 0.05) / (darker + 0.05);
}

export function qrContrast(design: QrDesign): {
  dots: number | null;
  markers: number | null;
  low: boolean;
} {
  const dots = contrastRatio(design.color, design.background);
  const border = contrastRatio(design.markerBorder, design.background);
  const center = contrastRatio(design.markerCenter, design.background);
  const markers =
    border === null || center === null ? null : Math.min(border, center);
  return {
    dots,
    markers,
    low:
      (dots !== null && dots < QR_MIN_CONTRAST) ||
      (markers !== null && markers < QR_MIN_CONTRAST),
  };
}

export function qrBackgroundRadius(
  count: number,
  quiet: number,
  shape: QrShape,
): number {
  if (shape === "square") return 0;
  const extent = count + quiet * 2;
  // A rounded rect with radius r puts its corner arc centre at
  // (-quiet + r, -quiet + r). Keep the outer finder cell inside that arc so
  // every shape keeps the three finder patterns intact and scannable.
  const finderSafe = Math.floor((quiet + 0.5) / (1 - Math.SQRT1_2));
  if (shape === "rounded") return Math.min(2, finderSafe);
  return Math.max(2, Math.min(extent / 2, finderSafe));
}
