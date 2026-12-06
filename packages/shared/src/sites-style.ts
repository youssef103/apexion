/**
 * Single source of truth for site block/section styling.
 *
 * The published-site renderer and the builder canvas both derive their styles
 * from this module so what the editor shows is what gets published. Every value
 * is validated here; anything that does not match a strict pattern is dropped,
 * never passed through. No React import: `styleToReactCss` returns a plain
 * camelCase object.
 *
 * Responsive overrides live in the same flat `settings` record as the base
 * values, using a breakpoint prefix: `tablet.padding` (applies at <=820px) and
 * `phone.padding` (applies at <=640px). Overrides cascade desktop-first, so a
 * tablet override also applies at phone width unless the phone overrides it.
 */

export type StyleBreakpoint = "base" | "tablet" | "phone";

export const BREAKPOINTS: readonly {
  readonly id: StyleBreakpoint;
  /** Inclusive max viewport width in px; null for the base (desktop) style. */
  readonly maxWidth: number | null;
}[] = [
  { id: "base", maxWidth: null },
  { id: "tablet", maxWidth: 820 },
  { id: "phone", maxWidth: 640 },
];

/** Cascade order: later breakpoints win. */
export const STYLE_BREAKPOINT_IDS: readonly StyleBreakpoint[] = BREAKPOINTS.map(
  (breakpoint) => breakpoint.id,
);

/** What an element is, which decides the properties that apply to it. */
export type StyleScope = "block" | "section" | "spacer";

export type StylePropId =
  | "color"
  | "background"
  | "align"
  | "fontSize"
  | "padding"
  | "margin"
  | "radius"
  | "width"
  | "hidden"
  | "height"
  | "paddingY"
  | "gap"
  | "backgroundImage"
  | "minHeight";

/** Settings record as stored on a block or section. */
export type StyleSettings = Readonly<Record<string, string>>;
/** Validated values, keyed by property id, in the stored (settings) form. */
export type StyleValues = Partial<Record<StylePropId, string>>;
/** A CSS declaration as `[property, value]`. */
export type CssDeclaration = readonly [property: string, value: string];

export type StylePropDef = {
  readonly id: StylePropId;
  readonly scopes: readonly StyleScope[];
  /** Human hint for inspectors, e.g. "#rrggbb". */
  readonly kind: "color" | "length" | "lengths" | "enum" | "percent" | "flag" | "url";
  /** Returns the canonical stored value, or null when invalid. */
  readonly validate: (value: string) => string | null;
  /** Declarations for an already validated value at a breakpoint. */
  readonly css: (value: string, breakpoint: StyleBreakpoint) => CssDeclaration[];
  /** camelCase React style entries for an already validated value. */
  readonly react: (value: string) => Record<string, string>;
};

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const ALIGN_VALUES = ["left", "center", "right", "justify"] as const;

/** https absolute or root-relative only; no quotes, parens, whitespace, `<>`, `\`, `;`, braces. */
const URL_CHARS = String.raw`[^\s"'<>()\\;{}\x00-\x1f]`;
const HTTPS_URL = new RegExp(`^https://${URL_CHARS}{1,1000}$`);
const ROOT_URL = new RegExp(`^/(?!/)${URL_CHARS}{0,1000}$`);

/** Returns the URL when it is safe to emit in markup or a CSS url(), else null. */
export function sanitizeSiteUrl(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return HTTPS_URL.test(trimmed) || ROOT_URL.test(trimmed) ? trimmed : null;
}

type LengthOptions = { min: number; max: number; bare: boolean };

/** Parses `12px` (or bare `12` when allowed); returns the integer or null. */
function parseLength(value: string, options: LengthOptions): number | null {
  const match = options.bare
    ? /^(\d{1,4})(?:px)?$/.exec(value)
    : /^(\d{1,4})px$/.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= options.min && n <= options.max ? n : null;
}

/** `0` or `Npx`, 1-4 space separated values (CSS shorthand order). */
function validateLengths(value: string, max: number): string | null {
  const parts = value.trim().split(/\s+/);
  if (parts.length < 1 || parts.length > 4) return null;
  for (const part of parts) {
    if (part === "0") continue;
    if (parseLength(part, { min: 0, max, bare: false }) === null) return null;
  }
  return parts.join(" ");
}

function numberProp(
  id: StylePropId,
  scopes: readonly StyleScope[],
  cssProperty: string,
  options: LengthOptions,
  reactKey: string,
): StylePropDef {
  const toValue = (value: string) => `${parseLength(value, options)}px`;
  return {
    id,
    scopes,
    kind: "length",
    validate: (value) => {
      const n = parseLength(value.trim(), options);
      return n === null ? null : String(n);
    },
    css: (value) => [[cssProperty, toValue(value)]],
    react: (value) => ({ [reactKey]: toValue(value) }),
  };
}

const BLOCK_AND_SECTION = ["block", "section"] as const;

const DEFINITIONS: readonly StylePropDef[] = [
  {
    id: "color",
    scopes: BLOCK_AND_SECTION,
    kind: "color",
    validate: (value) => (HEX_COLOR.test(value.trim()) ? value.trim() : null),
    css: (value) => [["color", value]],
    react: (value) => ({ color: value }),
  },
  {
    id: "background",
    scopes: BLOCK_AND_SECTION,
    kind: "color",
    validate: (value) => (HEX_COLOR.test(value.trim()) ? value.trim() : null),
    css: (value) => [["background-color", value]],
    react: (value) => ({ backgroundColor: value }),
  },
  {
    id: "align",
    scopes: BLOCK_AND_SECTION,
    kind: "enum",
    validate: (value) =>
      (ALIGN_VALUES as readonly string[]).includes(value.trim())
        ? value.trim()
        : null,
    css: (value) => [["text-align", value]],
    react: (value) => ({ textAlign: value }),
  },
  {
    id: "fontSize",
    scopes: BLOCK_AND_SECTION,
    kind: "length",
    validate: (value) => {
      const n = parseLength(value.trim(), { min: 6, max: 200, bare: false });
      return n === null ? null : `${n}px`;
    },
    css: (value) => [["font-size", value]],
    react: (value) => ({ fontSize: value }),
  },
  {
    id: "padding",
    scopes: BLOCK_AND_SECTION,
    kind: "lengths",
    validate: (value) => validateLengths(value, 600),
    css: (value) => [["padding", value]],
    react: (value) => ({ padding: value }),
  },
  {
    id: "margin",
    scopes: ["block", "section", "spacer"],
    kind: "lengths",
    validate: (value) => validateLengths(value, 600),
    css: (value) => [["margin", value]],
    react: (value) => ({ margin: value }),
  },
  {
    id: "radius",
    scopes: BLOCK_AND_SECTION,
    kind: "length",
    validate: (value) => {
      const trimmed = value.trim();
      if (trimmed === "0") return "0";
      const n = parseLength(trimmed, { min: 0, max: 200, bare: false });
      return n === null ? null : `${n}px`;
    },
    css: (value) => [["border-radius", value]],
    react: (value) => ({ borderRadius: value }),
  },
  {
    id: "width",
    scopes: BLOCK_AND_SECTION,
    kind: "percent",
    validate: (value) => {
      const match = /^(\d{2,3})%?$/.exec(value.trim());
      if (!match) return null;
      const n = Number(match[1]);
      return n >= 10 && n <= 100 ? String(n) : null;
    },
    // `max-width:none` lets a block go wider than the default 70ch paragraph cap.
    css: (value) => [
      ["width", `${value}%`],
      ["max-width", "none"],
    ],
    react: (value) => ({ width: `${value}%`, maxWidth: "none" }),
  },
  {
    id: "hidden",
    scopes: ["block", "section", "spacer"],
    kind: "flag",
    validate: (value) => {
      const trimmed = value.trim();
      return trimmed === "1" || trimmed === "0" ? trimmed : null;
    },
    // "0" only matters as an override: it re-shows an element hidden at a wider
    // breakpoint. Every styled element is a block-level wrapper.
    css: (value, breakpoint) =>
      value === "1"
        ? [["display", "none"]]
        : breakpoint === "base"
          ? []
          : [["display", "block"]],
    react: (value): Record<string, string> =>
      value === "1" ? { display: "none" } : {},
  },
  numberProp("height", ["spacer"], "height", { min: 0, max: 400, bare: true }, "height"),
  numberProp("paddingY", ["section"], "padding-block", { min: 0, max: 600, bare: true }, "paddingBlock"),
  numberProp("gap", ["section"], "--gap", { min: 0, max: 200, bare: true }, "--gap"),
  {
    id: "backgroundImage",
    scopes: ["section"],
    kind: "url",
    validate: (value) => sanitizeSiteUrl(value),
    css: (value) => [
      ["background-image", `url("${value}")`],
      ["background-size", "cover"],
      ["background-position", "center"],
    ],
    react: (value) => ({
      backgroundImage: `url("${value}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    }),
  },
  numberProp("minHeight", ["section"], "min-height", { min: 0, max: 1200, bare: true }, "minHeight"),
];

/** Every supported style property, in the order declarations are emitted. */
export const STYLE_PROPS: Readonly<Record<StylePropId, StylePropDef>> =
  Object.fromEntries(DEFINITIONS.map((def) => [def.id, def])) as Record<
    StylePropId,
    StylePropDef
  >;

export const STYLE_PROP_IDS: readonly StylePropId[] = DEFINITIONS.map(
  (def) => def.id,
);

export function isStylePropId(value: string): value is StylePropId {
  return Object.prototype.hasOwnProperty.call(STYLE_PROPS, value);
}

/** The settings key for a property at a breakpoint: `color` or `phone.color`. */
export function responsiveKey(
  breakpoint: StyleBreakpoint,
  prop: StylePropId,
): string {
  return breakpoint === "base" ? prop : `${breakpoint}.${prop}`;
}

/** Splits a settings key into breakpoint and property; null for anything else. */
export function parseStyleKey(
  key: string,
): { breakpoint: StyleBreakpoint; prop: StylePropId } | null {
  const dot = key.indexOf(".");
  const breakpoint = dot === -1 ? "base" : key.slice(0, dot);
  const prop = dot === -1 ? key : key.slice(dot + 1);
  if (breakpoint !== "base" && breakpoint !== "tablet" && breakpoint !== "phone")
    return null;
  // `base.color` is not a valid key: the base style has no prefix.
  if (dot !== -1 && breakpoint === "base") return null;
  return isStylePropId(prop) ? { breakpoint, prop } : null;
}

/**
 * Validates one value. Returns the canonical stored form (trimmed, bare numbers
 * for unitless props) or null when it is not a safe value for the property.
 */
export function sanitizeStyleValue(
  prop: StylePropId | string,
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string" || !isStylePropId(prop)) return null;
  if (value.length > 1200) return null;
  return STYLE_PROPS[prop].validate(value);
}

/** True when `prop` applies to elements of `scope`. */
export function stylePropAppliesTo(prop: StylePropId, scope: StyleScope): boolean {
  return STYLE_PROPS[prop].scopes.includes(scope);
}

/** The valid values a breakpoint sets itself (no cascade from wider ones). */
export function ownStyle(
  settings: StyleSettings | null | undefined,
  breakpoint: StyleBreakpoint,
  scope: StyleScope = "block",
): StyleValues {
  const out: StyleValues = {};
  if (!settings) return out;
  for (const prop of STYLE_PROP_IDS) {
    if (!stylePropAppliesTo(prop, scope)) continue;
    const raw = settings[responsiveKey(breakpoint, prop)];
    const value = sanitizeStyleValue(prop, raw);
    if (value !== null) out[prop] = value;
  }
  return out;
}

/**
 * The effective style at a breakpoint: base, then tablet (for tablet and
 * phone), then phone, each only overriding with valid values.
 */
export function resolveStyle(
  settings: StyleSettings | null | undefined,
  breakpoint: StyleBreakpoint = "base",
  scope: StyleScope = "block",
): StyleValues {
  const resolved: StyleValues = {};
  for (const id of STYLE_BREAKPOINT_IDS) {
    Object.assign(resolved, ownStyle(settings, id, scope));
    if (id === breakpoint) break;
  }
  return resolved;
}

/** True when any breakpoint carries at least one valid value for the scope. */
export function hasStyle(
  settings: StyleSettings | null | undefined,
  scope: StyleScope = "block",
): boolean {
  return STYLE_BREAKPOINT_IDS.some(
    (id) => Object.keys(ownStyle(settings, id, scope)).length > 0,
  );
}

function declarationsFor(
  values: StyleValues,
  breakpoint: StyleBreakpoint,
): CssDeclaration[] {
  const out: CssDeclaration[] = [];
  for (const prop of STYLE_PROP_IDS) {
    const value = values[prop];
    if (value === undefined) continue;
    out.push(...STYLE_PROPS[prop].css(value, breakpoint));
  }
  return out;
}

/**
 * Declarations a breakpoint contributes on its own, in stable order. Base
 * declarations are the plain style; tablet/phone are the media-query overrides.
 */
export function styleDeclarations(
  settings: StyleSettings | null | undefined,
  breakpoint: StyleBreakpoint,
  scope: StyleScope = "block",
): CssDeclaration[] {
  return declarationsFor(ownStyle(settings, breakpoint, scope), breakpoint);
}

/** Per-breakpoint declaration lists for one element. */
export function styleDeclarationsByBreakpoint(
  settings: StyleSettings | null | undefined,
  scope: StyleScope = "block",
): Record<StyleBreakpoint, CssDeclaration[]> {
  return {
    base: styleDeclarations(settings, "base", scope),
    tablet: styleDeclarations(settings, "tablet", scope),
    phone: styleDeclarations(settings, "phone", scope),
  };
}

/**
 * Plain camelCase style object for the canvas: the effective style at a
 * breakpoint (cascade included). `hidden` becomes `display:none` unless
 * `includeHidden` is false, so the canvas can show hidden elements dimmed.
 */
export function styleToReactCss(
  settings: StyleSettings | null | undefined,
  breakpoint: StyleBreakpoint = "base",
  scope: StyleScope = "block",
  options: { includeHidden?: boolean } = {},
): Record<string, string> {
  const values = resolveStyle(settings, breakpoint, scope);
  const out: Record<string, string> = {};
  for (const prop of STYLE_PROP_IDS) {
    if (prop === "hidden" && options.includeHidden === false) continue;
    const value = values[prop];
    if (value === undefined) continue;
    Object.assign(out, STYLE_PROPS[prop].react(value));
  }
  return out;
}

export type StyleCssEntry = {
  /** Trusted selector built by the caller (letters, digits, `-_.#>` and spaces only). */
  selector: string;
  settings: StyleSettings | null | undefined;
  scope?: StyleScope;
};

const SAFE_SELECTOR = /^[A-Za-z0-9_.#>\s-]{1,200}$/;

function ruleText(selector: string, declarations: CssDeclaration[]): string {
  return `${selector}{${declarations.map(([p, v]) => `${p}:${v}`).join(";")}}`;
}

/**
 * Rules for many elements, grouped so one `<style>` carries all base rules,
 * then one `@media (max-width:820px)` block, then one for 640px.
 */
export function stylesToCss(entries: readonly StyleCssEntry[]): string {
  const sections: string[] = [];
  for (const breakpoint of BREAKPOINTS) {
    const rules: string[] = [];
    for (const entry of entries) {
      if (!SAFE_SELECTOR.test(entry.selector)) continue;
      const declarations = styleDeclarations(
        entry.settings,
        breakpoint.id,
        entry.scope ?? "block",
      );
      if (declarations.length) rules.push(ruleText(entry.selector, declarations));
    }
    if (!rules.length) continue;
    sections.push(
      breakpoint.maxWidth === null
        ? rules.join("\n")
        : `@media (max-width:${breakpoint.maxWidth}px){${rules.join("")}}`,
    );
  }
  return sections.join("\n");
}

/** CSS (base rule plus media-query overrides) for one element. */
export function styleToCss(
  settings: StyleSettings | null | undefined,
  selector: string,
  scope: StyleScope = "block",
): string {
  return stylesToCss([{ selector, settings, scope }]);
}

/** A short, stable, class-safe hash of an id (`[0-9a-z]` only). */
export function styleHash(input: string): string {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

/** Stable class for a block (`b`) or section (`s`) derived from its id. */
export function styleClassName(kind: "b" | "s", id: string): string {
  return `sc-${kind}-${styleHash(id)}`;
}

// ---------------------------------------------------------------------------
// Global styles (document.settings)
// ---------------------------------------------------------------------------

/**
 * Font stacks built from fonts already on the visitor's device. Published pages
 * run under `default-src 'none'`, so web fonts cannot load; ids map to stacks.
 */
export const GLOBAL_FONTS: readonly {
  readonly id: string;
  readonly label: string;
  readonly stack: string;
}[] = [
  { id: "system", label: "System", stack: 'ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif' },
  { id: "humanist", label: "Humanist", stack: 'Seravek,"Gill Sans Nova",Ubuntu,Calibri,"DejaVu Sans",system-ui,sans-serif' },
  { id: "geometric", label: "Geometric", stack: 'Avenir,Montserrat,Corbel,"URW Gothic","Century Gothic",system-ui,sans-serif' },
  { id: "rounded", label: "Rounded", stack: 'ui-rounded,"Hiragino Maru Gothic ProN",Quicksand,"Arial Rounded MT","Arial Rounded MT Bold",Calibri,system-ui,sans-serif' },
  { id: "serif", label: "Serif", stack: '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif' },
  { id: "slab", label: "Slab serif", stack: 'Rockwell,"Rockwell Nova","Roboto Slab","DejaVu Serif","Sitka Text",serif' },
  { id: "mono", label: "Monospace", stack: 'ui-monospace,"Cascadia Code","Source Code Pro",Menlo,Consolas,"DejaVu Sans Mono",monospace' },
];

export const GLOBAL_STYLE_KEYS = [
  "global.font",
  "global.headingFont",
  "global.accent",
  "global.buttonRadius",
  "global.contentWidth",
] as const;
export type GlobalStyleKey = (typeof GLOBAL_STYLE_KEYS)[number];

export const GLOBAL_STYLE_LIMITS = {
  buttonRadius: { min: 0, max: 48 },
  contentWidth: { min: 640, max: 1280 },
} as const;

export function globalFontStack(id: string | null | undefined): string | null {
  if (!id) return null;
  return GLOBAL_FONTS.find((font) => font.id === id)?.stack ?? null;
}

/** Validates one global value; returns the canonical stored form or null. */
export function sanitizeGlobalStyleValue(
  key: GlobalStyleKey | string,
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string" || value.length > 200) return null;
  const trimmed = value.trim();
  switch (key) {
    case "global.font":
    case "global.headingFont":
      return GLOBAL_FONTS.some((font) => font.id === trimmed) ? trimmed : null;
    case "global.accent":
      return HEX_COLOR.test(trimmed) ? trimmed : null;
    case "global.buttonRadius": {
      const n = parseLength(trimmed, { ...GLOBAL_STYLE_LIMITS.buttonRadius, bare: true });
      return n === null ? null : String(n);
    }
    case "global.contentWidth": {
      const n = parseLength(trimmed, { ...GLOBAL_STYLE_LIMITS.contentWidth, bare: true });
      return n === null ? null : String(n);
    }
    default:
      return null;
  }
}

export type ResolvedGlobalStyle = Partial<Record<GlobalStyleKey, string>>;

/** The valid global values in a document's settings record. */
export function resolveGlobalStyle(
  settings: StyleSettings | null | undefined,
): ResolvedGlobalStyle {
  const out: ResolvedGlobalStyle = {};
  if (!settings) return out;
  for (const key of GLOBAL_STYLE_KEYS) {
    const value = sanitizeGlobalStyleValue(key, settings[key]);
    if (value !== null) out[key] = value;
  }
  return out;
}

/**
 * CSS for the global styles, placed after the brand-board theme so it wins.
 * Empty string when nothing valid is set. Selectors match the published shell
 * (`.site-shell`, `.site-content`), which the canvas mirrors.
 */
export function globalStyleToCss(
  settings: StyleSettings | null | undefined,
): string {
  const global = resolveGlobalStyle(settings);
  const vars: string[] = [];
  const rules: string[] = [];
  const font = globalFontStack(global["global.font"]);
  if (font) {
    vars.push(`--site-font:${font}`);
    rules.push(`.site-body{font-family:var(--site-font)}`);
  }
  const headingFont = globalFontStack(global["global.headingFont"]);
  if (headingFont) {
    vars.push(`--site-heading-font:${headingFont}`);
    rules.push(
      `.site-content h1,.site-content h2,.site-content h3{font-family:var(--site-heading-font)}`,
    );
  }
  const accent = global["global.accent"];
  if (accent) {
    vars.push(`--site-accent:${accent}`, `--brand-color-1:${accent}`);
    rules.push(
      `.site-content .button{background:var(--site-accent)}`,
      `.site-content a:not(.button){color:var(--site-accent)}`,
    );
  }
  const radius = global["global.buttonRadius"];
  if (radius !== undefined) {
    vars.push(`--site-button-radius:${radius}px`);
    rules.push(`.site-content .button{border-radius:var(--site-button-radius)}`);
  }
  const width = global["global.contentWidth"];
  if (width !== undefined) {
    vars.push(`--site-content-width:${width}px`);
    rules.push(`.site-shell{max-width:var(--site-content-width)}`);
  }
  if (!vars.length) return "";
  return `:root{${vars.join(";")}}\n${rules.join("\n")}\n`;
}

/** CSS variables for the canvas wrapper (React-style object, custom properties). */
export function globalStyleVars(
  settings: StyleSettings | null | undefined,
): Record<string, string> {
  const global = resolveGlobalStyle(settings);
  const out: Record<string, string> = {};
  const font = globalFontStack(global["global.font"]);
  if (font) out["--site-font"] = font;
  const headingFont = globalFontStack(global["global.headingFont"]);
  if (headingFont) out["--site-heading-font"] = headingFont;
  const accent = global["global.accent"];
  if (accent) {
    out["--site-accent"] = accent;
    out["--brand-color-1"] = accent;
  }
  const radius = global["global.buttonRadius"];
  if (radius !== undefined) out["--site-button-radius"] = `${radius}px`;
  const width = global["global.contentWidth"];
  if (width !== undefined) out["--site-content-width"] = `${width}px`;
  return out;
}

// ---------------------------------------------------------------------------
// Content helpers for the new block types
// ---------------------------------------------------------------------------

export const FAQ_MAX_ITEMS = 30;
export const LOGOS_MAX = 8;

/** FAQ items are separated by a blank line; first line is the question. */
export function parseFaqItems(
  content: string,
): { question: string; answer: string[] }[] {
  return content
    .split(/\r?\n[ \t]*\r?\n/)
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    )
    .filter((lines) => lines.length > 0)
    .slice(0, FAQ_MAX_ITEMS)
    .map(([question, ...answer]) => ({ question: question!, answer }));
}

/**
 * One logo per line: a safe url, optionally followed by whitespace and alt
 * text. Unsafe urls are dropped. At most LOGOS_MAX are returned.
 */
export function parseLogos(urls: string): { url: string; alt: string }[] {
  const out: { url: string; alt: string }[] = [];
  for (const line of urls.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const space = trimmed.search(/\s/);
    const rawUrl = space === -1 ? trimmed : trimmed.slice(0, space);
    const url = sanitizeSiteUrl(rawUrl);
    if (!url) continue;
    const alt = (space === -1 ? "" : trimmed.slice(space + 1).trim()).slice(0, 120);
    out.push({ url, alt });
    if (out.length >= LOGOS_MAX) break;
  }
  return out;
}
