export type BrandBoardColor = { name: string; hex: string };

export type BrandBoardStyle = {
  label: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
};

export const BRAND_LOGO_SLOTS = [
  "logo1",
  "logo2",
  "onDark",
  "onPrimary",
  "transparent",
] as const;
export type BrandLogoSlot = (typeof BRAND_LOGO_SLOTS)[number];

export type BrandBoardTokensRecord = {
  colors: BrandBoardColor[];
  fontFamily: string;
  styles: BrandBoardStyle[];
  logoUrl: string | null;
  logos: Partial<Record<BrandLogoSlot, string>>;
};

const DEFAULT_FONT = "Arial";
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeColors(value: unknown): BrandBoardColor[] {
  const out: BrandBoardColor[] = [];
  const push = (name: string, hex: unknown) => {
    const h = text(hex);
    if (h && HEX.test(h) && out.length < 10) {
      out.push({ name: name.slice(0, 40) || `Color ${out.length + 1}`, hex: h.toUpperCase() });
    }
  };
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (typeof item === "string") push(`Color ${index + 1}`, item);
      else {
        const r = record(item);
        push(text(r["name"]) ?? `Color ${index + 1}`, r["hex"] ?? r["value"]);
      }
    });
  } else {
    // Legacy shape: { primary: "#112233", accent: "#445566" }
    for (const [name, hex] of Object.entries(record(value))) push(name, hex);
  }
  return out;
}

function normalizeStyles(value: unknown, fallback: string): BrandBoardStyle[] {
  if (!Array.isArray(value)) return [];
  const out: BrandBoardStyle[] = [];
  for (const item of value) {
    const r = record(item);
    const label = text(r["label"]);
    const size = Number(r["fontSize"]);
    const weight = Number(r["fontWeight"]);
    if (!label || !Number.isFinite(size) || size <= 0) continue;
    out.push({
      label: label.slice(0, 40),
      fontFamily: text(r["fontFamily"]) ?? fallback,
      fontSize: Math.round(size),
      fontWeight: Number.isFinite(weight) && weight > 0 ? Math.round(weight) : 400,
    });
    if (out.length >= 12) break;
  }
  return out;
}

function normalizeLogos(value: unknown): BrandBoardTokensRecord["logos"] {
  const r = record(value);
  const out: BrandBoardTokensRecord["logos"] = {};
  for (const slot of BRAND_LOGO_SLOTS) {
    const url = text(r[slot]);
    if (url && /^https:\/\//i.test(url)) out[slot] = url;
  }
  return out;
}

/**
 * Reads stored brand tokens in the current shape or the legacy `{fonts, colors}`
 * object-map shape. Never throws: a malformed row degrades to empty tokens so
 * one bad record cannot fail the whole list.
 */
export function normalizeBrandTokens(raw: unknown): BrandBoardTokensRecord {
  const r = record(raw);
  const fonts = record(r["fonts"]);
  const firstLegacyFont = Object.values(fonts).map(text).find(Boolean) ?? null;
  const fontFamily = text(r["fontFamily"]) ?? firstLegacyFont ?? DEFAULT_FONT;
  let styles = normalizeStyles(r["styles"], fontFamily);
  if (styles.length === 0 && Object.keys(fonts).length > 0) {
    styles = Object.entries(fonts)
      .map(([label, family]) => ({ label, family: text(family) }))
      .filter((entry): entry is { label: string; family: string } => entry.family !== null)
      .slice(0, 12)
      .map(({ label, family }, index) => ({
        label: label.charAt(0).toUpperCase() + label.slice(1),
        fontFamily: family,
        fontSize: index === 0 ? 32 : 16,
        fontWeight: index === 0 ? 600 : 400,
      }));
  }
  const logoUrl = text(r["logoUrl"]);
  return {
    colors: normalizeColors(r["colors"]),
    fontFamily,
    styles,
    logoUrl: logoUrl && /^https:\/\//i.test(logoUrl) ? logoUrl : null,
    logos: normalizeLogos(r["logos"]),
  };
}
