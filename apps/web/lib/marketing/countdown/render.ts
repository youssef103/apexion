import {
  changedRegion,
  encodeGif,
  transparentPixelGif,
  type GifFrame,
} from "./gif-encoder";
import { drawableText, layoutText } from "./font";
import {
  COUNTDOWN_LABELS,
  isRtlCountdownLanguage,
  localizeDigits,
  type CountdownLanguage,
} from "./labels";
import {
  countdownGifPalette,
  DEFAULT_COUNTDOWN_COLORS,
  type CountdownColorSet,
} from "./palette";

/** Countdown frames per GIF: one per second for a minute, as email clients run no JS. */
export const COUNTDOWN_MAX_FRAMES = 60;
/** Evergreen timers accept a per-recipient start up to this far in the past. */
export const EVERGREEN_MAX_AGE_MS = 90 * 86_400_000;
/** Output larger than this drops frames until it fits. */
export const COUNTDOWN_MAX_BYTES = 750_000;

export type CountdownTemplate =
  | "minimalist"
  | "simple"
  | "progress"
  | "ring"
  | "wheel"
  | "deadline_dial"
  | "round_grid"
  | "array_view"
  | "square_box";

export type CountdownParts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

export function countdownParts(remainingMs: number): CountdownParts {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * End instant of a timer. Fixed timers end at `endsAt`; evergreen timers run
 * `evergreenHours` from the recipient's start (`e`, unix seconds), falling back
 * to "now" when it is missing, in the future or older than 90 days.
 */
export function resolveCountdownWindow(input: {
  endsAt: string;
  createdAt: string;
  mode: "fixed" | "evergreen";
  evergreenHours: number;
  evergreenStart: number | null;
  now: number;
}): { startMs: number; endMs: number } {
  if (input.mode === "evergreen") {
    const durationMs = Math.max(1, input.evergreenHours) * 3_600_000;
    const candidate =
      input.evergreenStart !== null ? input.evergreenStart * 1000 : NaN;
    const start =
      Number.isFinite(candidate) &&
      candidate <= input.now + 60_000 &&
      candidate >= input.now - EVERGREEN_MAX_AGE_MS
        ? candidate
        : input.now;
    return { startMs: start, endMs: start + durationMs };
  }
  const end = Date.parse(input.endsAt);
  const created = Date.parse(input.createdAt);
  const endMs = Number.isFinite(end) ? end : input.now;
  return {
    startMs: Number.isFinite(created) && created < endMs ? created : endMs - 86_400_000,
    endMs,
  };
}

type RingMask = { xs: Int16Array; ys: Int16Array; angles: Float32Array };
const ringMasks = new Map<string, RingMask>();

/** Pixels of an annulus with their clockwise angle (0..1), cached per geometry. */
function ringMask(cx: number, cy: number, outer: number, inner: number): RingMask {
  const key = `${cx}:${cy}:${outer}:${inner}`;
  const cached = ringMasks.get(key);
  if (cached) return cached;
  const xs: number[] = [];
  const ys: number[] = [];
  const angles: number[] = [];
  for (let y = Math.floor(cy - outer); y <= Math.ceil(cy + outer); y++) {
    for (let x = Math.floor(cx - outer); x <= Math.ceil(cx + outer); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > outer || d < inner) continue;
      let angle = Math.atan2(dx, -dy) / (2 * Math.PI);
      if (angle < 0) angle += 1;
      xs.push(x);
      ys.push(y);
      angles.push(angle);
    }
  }
  const mask = { xs: Int16Array.from(xs), ys: Int16Array.from(ys), angles: Float32Array.from(angles) };
  if (ringMasks.size > 64) ringMasks.clear();
  ringMasks.set(key, mask);
  return mask;
}

class Canvas {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }
  set(x: number, y: number, c: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.pixels[y * this.width + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: number) {
    for (let j = Math.max(0, y); j < Math.min(this.height, y + h); j++) {
      this.pixels.fill(c, j * this.width + Math.max(0, x), j * this.width + Math.min(this.width, x + w));
    }
  }
  roundRect(x: number, y: number, w: number, h: number, r: number, c: number) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const dx = i < r ? r - i - 0.5 : i >= w - r ? i - (w - r) + 0.5 : 0;
        const dy = j < r ? r - j - 0.5 : j >= h - r ? j - (h - r) + 0.5 : 0;
        if (dx * dx + dy * dy <= r * r) this.set(x + i, y + j, c);
      }
    }
  }
  outline(x: number, y: number, w: number, h: number, t: number, c: number) {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }
  /** Ring from 12 o'clock clockwise; `fraction` of it in `on`, the rest in `off`. */
  ring(cx: number, cy: number, outer: number, inner: number, fraction: number, on: number, off: number) {
    const f = Math.max(0, Math.min(1, fraction));
    const mask = ringMask(cx, cy, outer, inner);
    for (let i = 0; i < mask.xs.length; i++) {
      this.set(mask.xs[i] ?? 0, mask.ys[i] ?? 0, (mask.angles[i] ?? 0) <= f ? on : off);
    }
  }
  disc(cx: number, cy: number, r: number, c: number) {
    this.ring(cx, cy, r, 0, 1, c, c);
  }
  /** Draws one line with its top-left corner at (x, y). */
  text(value: string, x: number, y: number, scale: number, c: number, rtl?: boolean) {
    for (const [rx, ry, rw, rh] of layoutText(value, scale, rtl).rects) {
      this.rect(x + rx, y + ry, rw, rh, c);
    }
  }
}

export function textWidth(value: string, scale: number, rtl?: boolean): number {
  return value.length === 0 ? 0 : layoutText(value, scale, rtl).width;
}

export function textHeight(value: string, scale: number, rtl?: boolean): number {
  return value.length === 0 ? 0 : layoutText(value, scale, rtl).height;
}

function centered(canvas: Canvas, value: string, cx: number, y: number, scale: number, c: number, rtl?: boolean) {
  canvas.text(value, Math.round(cx - textWidth(value, scale, rtl) / 2), y, scale, c, rtl);
}

function unitValues(parts: CountdownParts, dayDigits: number, digits: "latin" | "arabic"): string[] {
  return [
    String(Math.min(parts.days, 10 ** dayDigits - 1)).padStart(dayDigits, "0"),
    String(parts.hours).padStart(2, "0"),
    String(parts.minutes).padStart(2, "0"),
    String(parts.seconds).padStart(2, "0"),
  ].map((value) => localizeDigits(value, digits));
}

type LayoutOptions = {
  totalMs: number;
  dayDigits: number;
  language: CountdownLanguage;
  digits: "latin" | "arabic";
};

type Layout = { width: number; height: number; draw: (c: Canvas, parts: CountdownParts, remaining: number) => void };

function layoutFor(template: CountdownTemplate, options: LayoutOptions): Layout {
  const { totalMs, dayDigits, language, digits } = options;
  const rtl = isRtlCountdownLanguage(language);
  const labels = COUNTDOWN_LABELS[language].units;
  const shortLabels = COUNTDOWN_LABELS[language].short;
  const S = 5; // digit scale
  const L = 2; // label scale
  const labelH = Math.max(...labels.map((label) => textHeight(label, L, rtl)));
  const widestLabel = Math.max(...labels.map((label) => textWidth(label, L, rtl)));
  const zeroDays = localizeDigits("0".repeat(dayDigits), digits);
  const cellW = Math.max(textWidth(zeroDays, S), widestLabel) + 28;
  const gap = 14;
  const pad = 12;
  const lineValue = (p: CountdownParts) => unitValues(p, dayDigits, digits).join(":");
  const lineSample = localizeDigits("0".repeat(dayDigits) + ":00:00:00", digits);
  const lineWidth = textWidth(lineSample, 6);
  const totalDays = Math.max(1, Math.ceil(totalMs / 86_400_000));
  /** Visual slot of unit `index`: right-to-left languages put days on the right. */
  const slot = (index: number) => (rtl ? 3 - index : index);

  if (template === "minimalist" || template === "progress") {
    const width = lineWidth + pad * 2;
    const height = 7 * 6 + pad * 2 + (template === "progress" ? 18 : 0);
    return {
      width,
      height,
      draw(c, p, remaining) {
        c.text(lineValue(p), pad, pad, 6, 1);
        if (template === "progress") {
          const barY = pad + 42 + 8;
          c.roundRect(pad, barY, lineWidth, 8, 4, 3);
          const filled = Math.round(lineWidth * Math.max(0, Math.min(1, remaining / Math.max(1, totalMs))));
          if (filled > 0) {
            const w = Math.max(8, filled);
            // The bar drains toward the reading start: from the right in RTL.
            c.roundRect(rtl ? pad + lineWidth - w : pad, barY, w, 8, 4, 2);
          }
        }
      },
    };
  }

  if (template === "deadline_dial") {
    const dial = 92;
    const width = pad * 3 + dial + lineWidth;
    const height = Math.max(dial, 42 + 8 + labelH) + pad * 2;
    // Label centres under each digit group of the (always left-to-right) line.
    const charW = 6 * 6;
    const groupStarts = [0, dayDigits + 1, dayDigits + 4, dayDigits + 7];
    const groupLengths = [dayDigits, 2, 2, 2];
    return {
      width,
      height,
      draw(c, p, remaining) {
        const top = Math.round((height - (42 + 8 + labelH)) / 2);
        const dialX = rtl ? width - pad - dial : pad;
        const lineX = rtl ? pad : pad * 2 + dial;
        const cy = height / 2;
        c.ring(dialX + dial / 2, cy, dial / 2, dial / 2 - 12, remaining / Math.max(1, totalMs), 2, 3);
        const pct = localizeDigits(`${Math.ceil((100 * remaining) / Math.max(1, totalMs))}`, digits) + "%";
        centered(c, pct, dialX + dial / 2, Math.round(cy - 7), 2, 1);
        c.text(lineValue(p), lineX, top, 6, 1);
        shortLabels.forEach((label, index) => {
          const start = groupStarts[index]! * charW;
          const span = groupLengths[index]! * charW - 6;
          centered(c, label, lineX + start + span / 2, top + 42 + 8, L, 4, rtl);
        });
      },
    };
  }

  const ringy = template === "ring" || template === "wheel";
  const cellH = ringy ? cellW + 8 + labelH : 7 * S + 20 + 8 + labelH;
  const width = pad * 2 + cellW * 4 + gap * 3;
  const height = pad * 2 + cellH;
  return {
    width,
    height,
    draw(c, p) {
      const values = unitValues(p, dayDigits, digits);
      const fractions = [p.days / totalDays, p.hours / 24, p.minutes / 60, p.seconds / 60];
      values.forEach((value, index) => {
        const x = pad + slot(index) * (cellW + gap);
        const cx = x + cellW / 2;
        const label = labels[index] ?? "";
        if (ringy) {
          const r = cellW / 2;
          const cy = pad + r;
          if (template === "wheel") c.disc(cx, cy, r - 10, 6);
          c.ring(cx, cy, r, r - (template === "wheel" ? 10 : 6), fractions[index] ?? 0, 2, 3);
          centered(c, value, cx, cy - (7 * 4) / 2, value.length > 2 ? 3 : 4, 1);
          centered(c, label, cx, pad + cellW + 8, L, 4, rtl);
          return;
        }
        const boxH = 7 * S + 20;
        let digit = 1;
        if (template === "square_box") {
          c.rect(x, pad, cellW, boxH, 2);
          digit = 5;
        } else if (template === "round_grid") {
          c.roundRect(x, pad, cellW, boxH, 14, 6);
        } else if (template === "array_view") {
          c.roundRect(x, pad, cellW, boxH, 6, 7);
          c.outline(x, pad, cellW, boxH, 2, 2);
        } else if (slot(index) < values.length - 1) {
          // simple: colons between groups
          centered(c, ":", x + cellW + gap / 2, pad + 10, S, 4);
        }
        centered(c, value, cx, pad + 10, S, digit);
        centered(c, label, cx, pad + boxH + 8, L, 4, rtl);
      });
    },
  };
}

export type RenderCountdownInput = {
  template: CountdownTemplate;
  startMs: number;
  endMs: number;
  now: number;
  frames?: number;
  /**
   * After the end: `hide` is a 1×1 transparent pixel, `text` the expired
   * message, `image` the template's final zeroed frame (with the message as a
   * caption). An `image` with a URL is redirected by the route, not drawn.
   */
  expiredAction: "hide" | "text" | "image";
  expiredText: string;
  language?: CountdownLanguage;
  digits?: "latin" | "arabic";
  colors?: CountdownColorSet;
};

export type RenderedCountdown = {
  bytes: Uint8Array;
  frames: number;
  expired: boolean;
  width: number;
  height: number;
};

type Palette = [number, number, number][];

function renderExpiredText(text: string, palette: Palette, rtl: boolean): RenderedCountdown | null {
  const value = drawableText([...text].slice(0, 48).join(""));
  if (!value) return null;
  const scale = value.length > 24 ? 2 : 3;
  const width = Math.max(40, textWidth(value, scale, rtl) + 24);
  const height = textHeight(value, scale, rtl) + 24;
  const canvas = new Canvas(width, height);
  canvas.text(value, 12, 12, scale, 1, rtl);
  return {
    bytes: encodeGif({ width, height, palette, frames: [{ pixels: canvas.pixels, delayCs: 0 }] }),
    frames: 1,
    expired: true,
    width,
    height,
  };
}

/** The template's last frame (all zeros), optionally captioned: the "image" expired state. */
function renderExpiredFrame(layout: Layout, caption: string, palette: Palette, rtl: boolean): RenderedCountdown {
  const value = drawableText([...caption].slice(0, 48).join(""));
  const scale = 2;
  const captionH = value ? textHeight(value, scale, rtl) + 12 : 0;
  const width = Math.max(layout.width, value ? textWidth(value, scale, rtl) + 24 : 0);
  const height = layout.height + captionH;
  const frame = new Canvas(layout.width, layout.height);
  layout.draw(frame, countdownParts(0), 0);
  const canvas = new Canvas(width, height);
  const offset = Math.floor((width - layout.width) / 2);
  for (let y = 0; y < layout.height; y++) {
    canvas.pixels.set(frame.pixels.subarray(y * layout.width, (y + 1) * layout.width), y * width + offset);
  }
  if (value) centered(canvas, value, width / 2, layout.height, scale, 1, rtl);
  return {
    bytes: encodeGif({ width, height, palette, frames: [{ pixels: canvas.pixels, delayCs: 0 }] }),
    frames: 1,
    expired: true,
    width,
    height,
  };
}

/** Renders the countdown as an animated GIF starting at `now`, one frame per second. */
export function renderCountdownGif(input: RenderCountdownInput): RenderedCountdown {
  const language = input.language ?? "en";
  const digits = input.digits ?? "latin";
  const rtl = isRtlCountdownLanguage(language);
  const palette = countdownGifPalette(input.colors ?? DEFAULT_COUNTDOWN_COLORS);
  const remainingNow = input.endMs - input.now;
  const totalMs = Math.max(1000, input.endMs - input.startMs);
  const days = countdownParts(Math.max(0, remainingNow)).days;
  const dayDigits = days >= 100 ? 3 : 2;
  const layout = layoutFor(input.template, { totalMs, dayDigits, language, digits });
  if (remainingNow <= 0) {
    if (input.expiredAction === "text") {
      const text = renderExpiredText(input.expiredText, palette, rtl);
      if (text) return text;
    } else if (input.expiredAction === "image") {
      return renderExpiredFrame(layout, input.expiredText, palette, rtl);
    } else {
      return { bytes: transparentPixelGif(), frames: 1, expired: true, width: 1, height: 1 };
    }
  }
  const wanted = Math.max(1, Math.min(COUNTDOWN_MAX_FRAMES, input.frames ?? COUNTDOWN_MAX_FRAMES));
  // Frames past the end would all read 00:00:00:00; one final frame suffices.
  const count = Math.max(1, Math.min(wanted, Math.ceil(Math.max(0, remainingNow) / 1000) + 1));
  let frames = count;
  for (;;) {
    // Only the region that changed since the previous frame is stored.
    const gifFrames: GifFrame[] = [];
    let previous: Uint8Array | null = null;
    for (let index = 0; index < frames; index++) {
      const remaining = Math.max(0, remainingNow - index * 1000);
      const canvas = new Canvas(layout.width, layout.height);
      layout.draw(canvas, countdownParts(remaining), remaining);
      const last = gifFrames.at(-1);
      if (!previous) {
        gifFrames.push({ pixels: canvas.pixels, delayCs: 100 });
      } else {
        const region = changedRegion(previous, canvas.pixels, layout.width, layout.height);
        if (region) gifFrames.push({ pixels: region.pixels, rect: region.rect, delayCs: 100 });
        else if (last) last.delayCs += 100;
      }
      previous = canvas.pixels;
    }
    const bytes = encodeGif({ width: layout.width, height: layout.height, palette, frames: gifFrames });
    if (bytes.length <= COUNTDOWN_MAX_BYTES || frames <= 1) {
      return { bytes, frames, expired: remainingNow <= 0, width: layout.width, height: layout.height };
    }
    frames = Math.max(1, Math.floor(frames / 2));
  }
}
