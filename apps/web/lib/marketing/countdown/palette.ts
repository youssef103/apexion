/**
 * Countdown colours: explicit timer colours first, then the linked brand
 * board (or the workspace's default board), then built-in defaults. Shared by
 * the email GIF, the published-site markup and the dashboard preview.
 */

export type CountdownColorSet = {
  background: string;
  text: string;
  accent: string;
};

export type CountdownColorSource = "timer" | "brand" | "default";

export const DEFAULT_COUNTDOWN_COLORS: CountdownColorSet = {
  background: "#FFFFFF",
  text: "#111827",
  accent: "#4F46E5",
};

type Rgb = [number, number, number];

export function parseHex(value: string | undefined | null): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value?.trim() ?? "");
  if (!match) return null;
  let hex = match[1]!;
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function luminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * amount) as Rgb;
}

function saturation([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/**
 * Picks countdown colours from a brand board's named colours: names like
 * primary/brand/accent win the accent, text/ink/dark/foreground the text,
 * background/surface/canvas the background. Without names, the first
 * saturated colour is the accent and the darkest readable one the text.
 */
export function brandBoardCountdownColors(
  colors: readonly { name: string; hex: string }[],
): Partial<CountdownColorSet> {
  const valid = colors
    .map((color) => ({ name: color.name.toLowerCase(), rgb: parseHex(color.hex) }))
    .filter((color): color is { name: string; rgb: Rgb } => color.rgb !== null);
  if (valid.length === 0) return {};
  const named = (pattern: RegExp) => valid.find((color) => pattern.test(color.name));
  const out: Partial<CountdownColorSet> = {};

  const background = named(/\b(background|bg|surface|canvas|paper)\b/);
  if (background) out.background = toHex(background.rgb);
  const bg = background?.rgb ?? parseHex(DEFAULT_COUNTDOWN_COLORS.background)!;

  const accent =
    named(/\b(primary|brand|accent|main)\b/) ??
    valid.find((color) => color !== background && saturation(color.rgb) > 0.25) ??
    valid.find((color) => color !== background);
  if (accent) out.accent = toHex(accent.rgb);

  const text =
    named(/\b(text|ink|dark|foreground|body|black)\b/) ??
    [...valid]
      .filter((color) => color !== background && contrastRatio(color.rgb, bg) >= 4.5)
      .sort((a, b) => luminance(a.rgb) - luminance(b.rgb))[0];
  if (text) out.text = toHex(text.rgb);
  return out;
}

/**
 * Final colours for a timer. Each colour is taken from the timer, else the
 * brand board, else the default; text that would be unreadable on the chosen
 * background is swapped for near-black or white.
 */
export function resolveCountdownColors(input: {
  explicit?: Partial<CountdownColorSet> | null;
  brand?: Partial<CountdownColorSet> | null;
}): CountdownColorSet & { source: CountdownColorSource } {
  const explicit = input.explicit ?? {};
  const brand = input.brand ?? {};
  const pick = (key: keyof CountdownColorSet) => {
    const own = parseHex(explicit[key]);
    if (own) return { value: toHex(own), from: "timer" as const };
    const board = parseHex(brand[key]);
    if (board) return { value: toHex(board), from: "brand" as const };
    return { value: DEFAULT_COUNTDOWN_COLORS[key], from: "default" as const };
  };
  const background = pick("background");
  const text = pick("text");
  const accent = pick("accent");
  const bg = parseHex(background.value)!;
  let textValue = text.value;
  if (contrastRatio(parseHex(textValue)!, bg) < 3) {
    const dark = parseHex(DEFAULT_COUNTDOWN_COLORS.text)!;
    textValue = contrastRatio(dark, bg) >= contrastRatio([255, 255, 255], bg) ? toHex(dark) : "#FFFFFF";
  }
  const froms = [background.from, text.from, accent.from];
  const source: CountdownColorSource = froms.includes("timer")
    ? "timer"
    : froms.includes("brand")
      ? "brand"
      : "default";
  return { background: background.value, text: textValue, accent: accent.value, source };
}

/** Derived shades every template uses, as hex. */
export function countdownShades(colors: CountdownColorSet) {
  const bg = parseHex(colors.background) ?? [255, 255, 255];
  const text = parseHex(colors.text) ?? [17, 24, 39];
  const accent = parseHex(colors.accent) ?? [79, 70, 229];
  const white: Rgb = [255, 255, 255];
  const onAccent =
    contrastRatio(white, accent) >= contrastRatio(text, accent) ? white : text;
  return {
    background: toHex(bg),
    text: toHex(text),
    accent: toHex(accent),
    track: toHex(mix(bg, text, 0.12)),
    label: toHex(mix(bg, text, 0.6)),
    onAccent: toHex(onAccent),
    tint: toHex(mix(bg, accent, 0.1)),
    subtle: toHex(mix(bg, text, 0.03)),
  };
}

/** The 8-entry GIF palette, in the index order the renderer draws with. */
export function countdownGifPalette(colors: CountdownColorSet): Rgb[] {
  const shades = countdownShades(colors);
  return [
    shades.background, // 0 background
    shades.text, // 1 text
    shades.accent, // 2 accent
    shades.track, // 3 muted track
    shades.label, // 4 label
    shades.onAccent, // 5 text on accent
    shades.tint, // 6 accent tint
    shades.subtle, // 7 subtle
  ].map((hex) => parseHex(hex)!);
}
