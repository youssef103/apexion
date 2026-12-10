/**
 * Bitmap text for the countdown GIF (email images cannot use web fonts).
 *
 * Latin capitals, digits, Arabic-Indic digits and a little punctuation come
 * from a 5×7 pixel font drawn in blocks of `scale` pixels. Arabic letters are
 * shaped into their joined presentation forms (see `arabic.ts`) and drawn
 * from a precomputed 1-bit glyph table (`arabic-glyphs.ts`), then the line is
 * put in visual order with a small bidi pass. Anything else is dropped.
 */
import {
  ARABIC_GLYPH_BASELINE,
  ARABIC_GLYPH_DATA,
  ARABIC_GLYPH_HEIGHT,
} from "./arabic-glyphs";
import {
  hasArabic,
  isArabicMark,
  isShapeableArabic,
  shapeArabic,
  visualOrder,
} from "./arabic";

export { localizeDigits } from "./labels";

const GLYPHS: Record<string, readonly string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "10001", "11001", "10101", "10011", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "10001", "01010", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  // Arabic-Indic digits ٠–٩, drawn on the same 5×7 grid as the Latin ones.
  "\u0660": ["00000", "00000", "00000", "01110", "01110", "00000", "00000"],
  "\u0661": ["01000", "00100", "00100", "00100", "00100", "00100", "00100"],
  "\u0662": ["10001", "10010", "11100", "10000", "10000", "10000", "10000"],
  "\u0663": ["10101", "10101", "11010", "10000", "10000", "10000", "10000"],
  "\u0664": ["00111", "01000", "00110", "01000", "10000", "10000", "01111"],
  "\u0665": ["00100", "01010", "10001", "10001", "10001", "10001", "01110"],
  "\u0666": ["11110", "00010", "00010", "00010", "00010", "00010", "00010"],
  "\u0667": ["10001", "10001", "01010", "01010", "01010", "00100", "00100"],
  "\u0668": ["00100", "00100", "01010", "01010", "01010", "10001", "10001"],
  "\u0669": ["01110", "10010", "10010", "01110", "00010", "00010", "00010"],
};

export const GLYPH_WIDTH = 5;
export const GLYPH_HEIGHT = 7;

const ARABIC_PUNCTUATION = new Set([0x060c, 0x061b, 0x061f]);

function isDrawable(ch: string): boolean {
  if (ch in GLYPHS) return true;
  const code = ch.codePointAt(0) ?? 0;
  return isShapeableArabic(code) || ARABIC_PUNCTUATION.has(code);
}

/**
 * Upper-cases Latin letters and keeps only characters the bitmap fonts can
 * draw (Arabic letters included), in logical order with spaces collapsed.
 */
export function drawableText(text: string): string {
  return [...text.normalize("NFC").toUpperCase()]
    .filter((ch) => !isArabicMark(ch.codePointAt(0) ?? 0))
    .filter(isDrawable)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

export function glyph(ch: string): readonly string[] {
  return GLYPHS[ch] ?? GLYPHS[" "]!;
}

type ArabicGlyph = { advance: number; offset: number; width: number; rows: number[] };
const arabicGlyphs = new Map<number, ArabicGlyph | null>();

function arabicGlyph(code: number): ArabicGlyph | null {
  const cached = arabicGlyphs.get(code);
  if (cached !== undefined) return cached;
  const raw = ARABIC_GLYPH_DATA[code];
  let parsed: ArabicGlyph | null = null;
  if (raw) {
    const [advance, offset, width, body] = raw.split(",");
    parsed = {
      advance: Number(advance),
      offset: Number(offset),
      width: Number(width),
      rows: body ? body.split(".").map((row) => parseInt(row, 16)) : [],
    };
  }
  arabicGlyphs.set(code, parsed);
  return parsed;
}

/** Pixel rectangles of a laid-out line, relative to its top-left corner. */
export type TextLayout = {
  width: number;
  height: number;
  /** Distance from the top to the baseline. */
  baseline: number;
  rects: readonly (readonly [x: number, y: number, w: number, h: number])[];
};

/** Scale of the Arabic glyph table that pairs with a 5×7 font scale. */
export function arabicScale(scale: number): number {
  return Math.max(1, Math.floor(scale / 2));
}

const layouts = new Map<string, TextLayout>();

/**
 * Lays one line of (already drawable) text out at `scale`: shapes Arabic,
 * reorders bidi runs (`rtl` forces the paragraph direction) and returns the
 * pixels to set. Latin-only text keeps the original 5×7 metrics exactly.
 */
export function layoutText(value: string, scale: number, rtl?: boolean): TextLayout {
  const key = `${scale}:${rtl === undefined ? "" : rtl ? "r" : "l"}:${value}`;
  const cached = layouts.get(key);
  if (cached) return cached;

  const arabic = hasArabic(value);
  const a = arabicScale(scale);
  const latinHeight = GLYPH_HEIGHT * scale;
  const baseline = arabic ? Math.max(latinHeight, ARABIC_GLYPH_BASELINE * a) : latinHeight;
  const height = arabic ? baseline + (ARABIC_GLYPH_HEIGHT - ARABIC_GLYPH_BASELINE) * a : latinHeight;
  const visual = arabic ? visualOrder(shapeArabic(value), rtl) : value;

  const rects: [number, number, number, number][] = [];
  let cursor = 0;
  let width = 0;
  let previousKind: "latin" | "arabic" | "space" | null = null;
  for (const ch of visual) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === " ") {
      cursor += arabic ? 5 * a : (GLYPH_WIDTH + 1) * scale;
      previousKind = "space";
      continue;
    }
    const latin = GLYPHS[ch];
    if (latin) {
      if (previousKind === "arabic") cursor += scale;
      const top = baseline - latinHeight;
      for (let j = 0; j < GLYPH_HEIGHT; j++) {
        const row = latin[j] ?? "";
        for (let i = 0; i < GLYPH_WIDTH; i++) {
          if (row[i] === "1") rects.push([cursor + i * scale, top + j * scale, scale, scale]);
        }
      }
      width = Math.max(width, cursor + GLYPH_WIDTH * scale);
      cursor += (GLYPH_WIDTH + 1) * scale;
      previousKind = "latin";
      continue;
    }
    const shaped = arabicGlyph(code);
    if (!shaped) continue;
    const top = baseline - ARABIC_GLYPH_BASELINE * a;
    shaped.rows.forEach((bits, j) => {
      for (let i = 0; i < shaped.width; i++) {
        if (bits & (1 << (shaped.width - 1 - i))) {
          rects.push([cursor + (shaped.offset + i) * a, top + j * a, a, a]);
        }
      }
    });
    width = Math.max(width, cursor + Math.max(shaped.advance, shaped.offset + shaped.width) * a);
    cursor += shaped.advance * a;
    previousKind = "arabic";
  }
  // Glyphs may overhang to the left (negative offsets): shift everything right.
  const minX = rects.reduce((min, rect) => Math.min(min, rect[0]), 0);
  if (minX < 0) {
    for (const rect of rects) rect[0] -= minX;
    width -= minX;
  }
  const layout: TextLayout = { width, height, baseline, rects };
  if (layouts.size > 512) layouts.clear();
  layouts.set(key, layout);
  return layout;
}
