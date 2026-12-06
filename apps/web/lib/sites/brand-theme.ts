import type { BrandBoardTokens } from "@systemcraft/shared";

/**
 * Brand board tokens as CSS, shared by the publisher and the builder canvas so
 * both render the same theme. Every value is validated before it becomes CSS.
 * Selectors carry the `.site-content` prefix the published stylesheet uses, so
 * the theme actually outranks the defaults it overrides.
 */

function cssColor(value: string): string | null {
  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?([0-9a-fA-F]{2})?$/.test(value) ||
    /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(value)
    ? value
    : null;
}

function cssFont(value: string): string | null {
  return /^[A-Za-z0-9 ,_-]{1,80}$/.test(value) ? value : null;
}

const STYLE_SELECTORS: Record<string, string> = {
  "Heading 1": "h1",
  "Heading 2": "h2",
  "Heading 3": "h3",
  "Subtitle 1": "h2",
  "Subtitle 2": "h3",
  "Body 1": "p",
  "Body 2": "p",
  Caption: "small",
};

function safeCssNumber(value: number, min: number, max: number): number | null {
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

export function themeCss(tokens: BrandBoardTokens | null): string {
  if (!tokens) return "";
  const declarations: string[] = [];
  const colors = tokens.colors
    .map((color) => cssColor(color.hex))
    .filter((value): value is string => value !== null)
    .slice(0, 10);
  colors.forEach((color, index) =>
    declarations.push(`--brand-color-${index + 1}:${color}`),
  );
  const font = cssFont(tokens.fontFamily);
  if (font) declarations.push(`--brand-font:${font}`);
  const styleRules: string[] = [];
  for (const style of tokens.styles) {
    const selector = STYLE_SELECTORS[style.label];
    if (!selector) continue;
    const rule: string[] = [];
    const family = cssFont(style.fontFamily);
    if (family) rule.push(`font-family:${family}`);
    const size = safeCssNumber(style.fontSize, 8, 96);
    if (size !== null) rule.push(`font-size:${size}px`);
    const weight = safeCssNumber(style.fontWeight, 100, 900);
    if (weight !== null) rule.push(`font-weight:${weight}`);
    if (rule.length) styleRules.push(`.site-content ${selector}{${rule.join(";")}}`);
  }
  if (!declarations.length && !styleRules.length) return "";
  return `${declarations.length ? `:root{${declarations.join(";")}}` : ""}
.site-body{font-family:var(--brand-font,system-ui),system-ui,-apple-system,Segoe UI,sans-serif}
.site-content .button{background:var(--brand-color-1,#18181b);color:#fff}
.site-content a:not(.button){color:var(--brand-color-1,#2563eb)}
.site-content .countdown{color:var(--brand-color-1,#18181b)}
${styleRules.join("\n")}
`;
}

/** Only https image URLs with no quotes or whitespace reach a page. */
export function safeLogoUrl(value: string | null): string | null {
  if (!value || !/^https:\/\/[^\s"'<>]{1,1000}$/.test(value)) return null;
  return value;
}
