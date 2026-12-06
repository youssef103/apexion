import type { SiteDocument } from "@systemcraft/shared";

export type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;
export type QrDesign = QrDocument["design"];
export type QrShape = QrDesign["shape"];
export type QrType = QrDocument["type"];

export const QR_MAX_PAYLOAD_BYTES = 2300;
export const QR_MIN_CONTRAST = 3;
/** Above this module count a code gets dense enough to need a larger print. */
export const QR_DENSE_MODULES = 57;

export const QR_DEFAULT_DESIGN = {
  color: "#000000",
  background: "#ffffff",
  markerBorder: "#000000",
  markerCenter: "#000000",
} as const;

// ---------------------------------------------------------------------------
// Content per type

export type QrInputKind =
  "link" | "phone" | "sms" | "email" | "whatsapp" | "text";

export function qrInputKind(type: QrType): QrInputKind {
  switch (type) {
    case "call":
      return "phone";
    case "sms":
      return "sms";
    case "email":
      return "email";
    case "whatsapp":
      return "whatsapp";
    case "vcard":
      return "text";
    default:
      return "link";
  }
}

const PAYMENT_SCHEMES = new Set(["upi:", "bitcoin:", "ethereum:"]);
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const HOST_AND_PORT = /^[^/\s:]+:\d+(?:[/?#]|$)/;

/** Adds https:// to a bare address such as example.com/menu. */
export function normalizeUrl(value: string): string {
  const text = value.trim();
  if (!text || /\s/.test(text)) return text;
  if (HAS_SCHEME.test(text) && !HOST_AND_PORT.test(text)) return text;
  return `https://${text.replace(/^\/\//, "")}`;
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Digits with an optional leading +; formatting characters are dropped. */
export function normalizePhone(value: string): string {
  const stripped = value
    .trim()
    .replace(/^tel:/i, "")
    .replace(/[\s().-]/g, "");
  return stripped;
}

export function isValidPhone(value: string): boolean {
  return /^\+?\d{3,15}$/.test(normalizePhone(value));
}

function isValidEmailAddress(value: string): boolean {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
}

function splitSms(value: string): { phone: string; body: string } {
  const text = value.trim().replace(/^sms:/i, "");
  const query = text.indexOf("?");
  if (query >= 0) {
    return { phone: normalizePhone(text.slice(0, query)), body: "" };
  }
  // The number is the leading run of phone-looking words; the message is the
  // rest, so "+1 555 123 4567 see you at 5" splits after 4567.
  const words = text.split(/\s+/);
  let split = 0;
  while (split < words.length && /^[+\d().-]+$/.test(words[split]!)) split += 1;
  return {
    phone: normalizePhone(words.slice(0, split).join("")),
    body: words.slice(split).join(" "),
  };
}

/** What the scanned code actually contains for this document. */
export function qrPayload(document: QrDocument): string {
  const raw = document.value.trim();
  if (!raw) return "";
  switch (qrInputKind(document.type)) {
    case "phone":
      return `tel:${normalizePhone(raw)}`;
    case "sms": {
      if (/^sms:/i.test(raw) && raw.includes("?")) return raw;
      const { phone, body } = splitSms(raw);
      return `sms:${phone}${body ? `?body=${encodeURIComponent(body)}` : ""}`;
    }
    case "email": {
      const text = raw.replace(/^mailto:/i, "");
      return `mailto:${text}`;
    }
    case "whatsapp": {
      if (
        /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ||
        /^(wa\.me|api\.whatsapp\.com)/i.test(raw)
      ) {
        return normalizeUrl(raw);
      }
      return `https://wa.me/${normalizePhone(raw).replace(/^\+/, "")}`;
    }
    case "text":
      return raw;
    default:
      return normalizeUrl(raw);
  }
}

export function qrPayloadSize(document: QrDocument): number {
  return new TextEncoder().encode(qrPayload(document)).length;
}

export function isPayloadTooLong(document: QrDocument): boolean {
  return qrPayloadSize(document) > QR_MAX_PAYLOAD_BYTES;
}

export type QrValueIssueCode =
  | "empty"
  | "invalidUrl"
  | "unsafeScheme"
  | "invalidPhone"
  | "invalidEmail"
  | "insecureHttp"
  | "privateHost";

export type QrValueIssue = {
  code: QrValueIssueCode;
  severity: "error" | "warning";
};

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  const octets = host.split(".").map(Number);
  if (
    octets.length === 4 &&
    octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
  ) {
    const [a, b] = octets as [number, number, number, number];
    return (
      a === 10 ||
      a === 127 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    );
  }
  return false;
}

/** Problems with the typed content: errors block saving, warnings do not. */
export function qrValueIssues(document: QrDocument): QrValueIssue[] {
  const raw = document.value.trim();
  if (!raw) return [{ code: "empty", severity: "error" }];
  const kind = qrInputKind(document.type);
  switch (kind) {
    case "phone":
      return isValidPhone(raw)
        ? []
        : [{ code: "invalidPhone", severity: "error" }];
    case "sms": {
      if (/^sms:/i.test(raw) && raw.includes("?")) return [];
      return isValidPhone(splitSms(raw).phone)
        ? []
        : [{ code: "invalidPhone", severity: "error" }];
    }
    case "email": {
      const address = raw.replace(/^mailto:/i, "").split("?")[0] ?? "";
      return isValidEmailAddress(address)
        ? []
        : [{ code: "invalidEmail", severity: "error" }];
    }
    case "text":
      return [];
    case "whatsapp":
      if (
        !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) &&
        !/^(wa\.me|api\.whatsapp\.com)/i.test(raw)
      ) {
        return isValidPhone(raw)
          ? []
          : [{ code: "invalidPhone", severity: "error" }];
      }
      return linkIssues(document, raw);
    default:
      return linkIssues(document, raw);
  }
}

function linkIssues(document: QrDocument, raw: string): QrValueIssue[] {
  const url = parseUrl(normalizeUrl(raw));
  if (!url) return [{ code: "invalidUrl", severity: "error" }];
  const web = url.protocol === "http:" || url.protocol === "https:";
  const allowed =
    web || (document.type === "payment" && PAYMENT_SCHEMES.has(url.protocol));
  if (!allowed) return [{ code: "unsafeScheme", severity: "error" }];
  if (!web) return [];
  const host = url.hostname;
  if (
    !host ||
    !(host.includes(".") || isPrivateHost(host) || host.startsWith("["))
  ) {
    return [{ code: "invalidUrl", severity: "error" }];
  }
  const issues: QrValueIssue[] = [];
  if (url.protocol === "http:") {
    issues.push({ code: "insecureHttp", severity: "warning" });
  }
  if (isPrivateHost(host)) {
    issues.push({ code: "privateHost", severity: "warning" });
  }
  return issues;
}

export function qrHasBlockingIssue(document: QrDocument): boolean {
  return qrValueIssues(document).some((issue) => issue.severity === "error");
}

// ---------------------------------------------------------------------------
// Colors and scan reliability

type Rgb = { r: number; g: number; b: number };

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  gray: "#808080",
  grey: "#808080",
  navy: "#000080",
  teal: "#008080",
  maroon: "#800000",
  brown: "#a52a2a",
  pink: "#ffc0cb",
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

/** A color safe to put in an SVG or CSS attribute, or the fallback. */
export function safeColor(value: string, fallback: string): string {
  const rgb = parseHex(value);
  if (!rgb) return fallback;
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`;
}

export function isValidColor(value: string): boolean {
  return parseHex(value) !== null;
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
  /** Light modules on a darker background: many scanners cannot read these. */
  inverted: boolean;
  invalid: (
    "color" | "background" | "markerBorder" | "markerCenter" | "pageBackground"
  )[];
} {
  const dots = contrastRatio(design.color, design.background);
  const border = contrastRatio(design.markerBorder, design.background);
  const center = contrastRatio(design.markerCenter, design.background);
  const markers =
    border === null || center === null ? null : Math.min(border, center);
  const background = parseHex(design.background);
  const luminances = [design.color, design.markerBorder].map((value) => {
    const rgb = parseHex(value);
    return rgb && background
      ? relativeLuminance(rgb) > relativeLuminance(background)
      : false;
  });
  const invalid = (
    [
      "color",
      "background",
      "markerBorder",
      "markerCenter",
      "pageBackground",
    ] as const
  ).filter((key) => !isValidColor(design[key]));
  return {
    dots,
    markers,
    low:
      (dots !== null && dots < QR_MIN_CONTRAST) ||
      (markers !== null && markers < QR_MIN_CONTRAST),
    inverted: luminances.some(Boolean),
    invalid: [...invalid],
  };
}

/** Black or white text, whichever reads better on the given background. */
export function readableTextColor(background: string): string {
  const onDark = contrastRatio(background, "#ffffff") ?? 0;
  const onLight = contrastRatio(background, "#18181b") ?? 0;
  return onLight >= onDark ? "#18181b" : "#fafafa";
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

export function qrLogoHref(design: QrDesign): string | null {
  const key = design.logoKey?.trim();
  if (!key) return null;
  return key.startsWith("https://") ||
    (key.startsWith("/") && !key.startsWith("//"))
    ? key
    : null;
}

/** A filename-safe slug for downloads. */
export function qrFileName(name: string, extension: "png" | "svg"): string {
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "qr-code";
  return `${slug}.${extension}`;
}

export const QR_DOWNLOAD_SIZES = [256, 512, 1024, 2048] as const;

// ---------------------------------------------------------------------------
// Preview helpers: what a scan shows, whether it can scan, how big to print

export type QrDestinationKind =
  | "link"
  | "call"
  | "sms"
  | "email"
  | "whatsapp"
  | "payment"
  | "contact"
  | "text";

export type QrDestinationField =
  "path" | "to" | "subject" | "message" | "phone" | "email" | "org" | "text";

export type QrDestination = {
  kind: QrDestinationKind;
  /** Domain, number, address or name: always data, so render it left to right. */
  title: string;
  fields: { field: QrDestinationField; value: string }[];
  /** https or not for links; null when the notion does not apply. */
  secure: boolean | null;
};

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function clip(value: string, max: number): string {
  const text = value.trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function vcardValue(text: string, key: string): string {
  const pattern = new RegExp(`^${key}(?:;[^:\\r\\n]*)?:(.*)$`, "im");
  return (pattern.exec(text)?.[1] ?? "")
    .replace(/\\[,;]/g, (m) => m[1]!)
    .trim();
}

function contactDestination(text: string): QrDestination {
  const structured = vcardValue(text, "N")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse()
    .join(" ");
  const name = vcardValue(text, "FN") || structured;
  const fields: QrDestination["fields"] = [];
  const phone = vcardValue(text, "TEL");
  const email = vcardValue(text, "EMAIL");
  const org = vcardValue(text, "ORG").replace(/;+/g, " ").trim();
  if (phone) fields.push({ field: "phone", value: clip(phone, 40) });
  if (email) fields.push({ field: "email", value: clip(email, 80) });
  if (org) fields.push({ field: "org", value: clip(org, 80) });
  return { kind: "contact", title: clip(name, 80), fields, secure: null };
}

/**
 * What a phone would show for this content. Derived from the same payload the
 * code carries; it never fetches or resolves anything. Null when there is
 * nothing valid to show.
 */
export function qrDestination(document: QrDocument): QrDestination | null {
  const payload = qrPayload(document);
  if (!payload || qrHasBlockingIssue(document)) return null;

  if (/^tel:/i.test(payload)) {
    return {
      kind: "call",
      title: payload.replace(/^tel:/i, ""),
      fields: [],
      secure: null,
    };
  }
  if (/^sms:/i.test(payload)) {
    const rest = payload.replace(/^sms:/i, "");
    const query = rest.indexOf("?");
    const phone = query >= 0 ? rest.slice(0, query) : rest;
    const body =
      query >= 0
        ? (/(?:^|&)body=([^&]*)/i.exec(rest.slice(query + 1))?.[1] ?? "")
        : "";
    return {
      kind: "sms",
      title: phone,
      fields: body
        ? [{ field: "message", value: clip(safeDecode(body), 160) }]
        : [],
      secure: null,
    };
  }
  if (/^mailto:/i.test(payload)) {
    const rest = payload.replace(/^mailto:/i, "");
    const query = rest.indexOf("?");
    const address = safeDecode(query >= 0 ? rest.slice(0, query) : rest);
    const subject =
      query >= 0
        ? (/(?:^|&)subject=([^&]*)/i.exec(rest.slice(query + 1))?.[1] ?? "")
        : "";
    return {
      kind: "email",
      title: address,
      fields: subject
        ? [{ field: "subject", value: clip(safeDecode(subject), 120) }]
        : [],
      secure: null,
    };
  }
  if (/^BEGIN:VCARD/i.test(payload)) return contactDestination(payload);

  if (qrInputKind(document.type) === "text") {
    return {
      kind: "text",
      title: clip(payload.split(/\r?\n/)[0] ?? "", 80),
      fields:
        payload.includes("\n") || payload.length > 80
          ? [{ field: "text", value: clip(payload, 200) }]
          : [],
      secure: null,
    };
  }

  const url = parseUrl(payload);
  if (!url) {
    return { kind: "text", title: clip(payload, 80), fields: [], secure: null };
  }
  const web = url.protocol === "http:" || url.protocol === "https:";
  if (!web) {
    return {
      kind: "payment",
      title: clip(payload, 80),
      fields: [],
      secure: null,
    };
  }
  const path = `${url.pathname === "/" ? "" : url.pathname}${url.search}`;
  const fields = path
    ? [{ field: "path" as const, value: clip(path, 120) }]
    : [];
  const secure = url.protocol === "https:";
  if (document.type === "whatsapp") {
    const digits = /^\/(\d{3,15})\/?$/.exec(url.pathname)?.[1];
    return {
      kind: "whatsapp",
      title: digits ? `+${digits}` : url.hostname,
      fields: digits ? [] : fields,
      secure,
    };
  }
  return {
    kind: document.type === "payment" ? "payment" : "link",
    title: url.hostname,
    fields,
    secure,
  };
}

/**
 * Whether a typical scanner would find this code. A heuristic from the same
 * facts as the scan check, not a guarantee.
 */
export function qrScanOutcome(
  document: QrDocument,
  fits: boolean,
): "ok" | "unreadable" | "empty" {
  if (!qrPayload(document) || qrHasBlockingIssue(document) || !fits) {
    return "empty";
  }
  const contrast = qrContrast(document.design);
  return contrast.inverted || contrast.low ? "unreadable" : "ok";
}

/**
 * Rule of thumb for print: keep modules at least 0.4 mm and the code at least
 * 2 cm wide; phones read a code from roughly ten times its width.
 */
export function qrPrintGuide(count: number): {
  minCm: number;
  distanceCm: number;
} {
  const total = count + 8;
  const minCm = Math.max(2, Math.ceil(total * 0.04 * 2) / 2);
  return { minCm, distanceCm: Math.round(minCm * 10) };
}

/** Light and dark stand-ins to test a code against; page uses the design's. */
export type QrSurface = "page" | "light" | "dark";

export const QR_SURFACE_COLORS = { light: "#f4f4f5", dark: "#111113" } as const;

export function qrSurfaceColor(
  surface: QrSurface,
  pageBackground: string,
): string {
  if (surface === "page") {
    return safeColor(pageBackground, QR_DEFAULT_DESIGN.background);
  }
  return QR_SURFACE_COLORS[surface];
}
