/**
 * Scopes the published stylesheet so the builder canvas can render blocks with
 * the very rules the published page uses, without leaking into the app.
 *
 * The canvas root carries `data-bp="base|tablet|phone"`. Published
 * `@media (max-width:Npx)` rules become attribute selectors on that root, so a
 * device frame behaves like the matching viewport even though the real
 * viewport is wide.
 *
 * Viewport units (`vw`) would size from the app window, not the device frame,
 * so they become container units (`cqw`) of the canvas root, which is a
 * size container (see `CANVAS_CHROME_CSS`).
 */

import { DEFAULT_PAGE_LANGUAGE, PAGE_LANGUAGE_KEY, isRtlLanguage, storedPageLanguage } from "./page-language";

export const CANVAS_SCOPE = ".sc-canvas";

type Rule = { prelude: string; body: string };

function splitRules(css: string): Rule[] {
  const rules: Rule[] = [];
  let depth = 0;
  let start = 0;
  let preludeEnd = -1;
  for (let i = 0; i < css.length; i += 1) {
    const char = css[i];
    if (char === "{") {
      if (depth === 0) preludeEnd = i;
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        rules.push({ prelude: css.slice(start, preludeEnd).trim(), body: css.slice(preludeEnd + 1, i) });
        start = i + 1;
      } else if (depth < 0) {
        depth = 0;
        start = i + 1;
      }
    }
  }
  return rules;
}

/** `6vw` -> `6cqw`: sizes follow the device frame instead of the app window. */
export function viewportToContainerUnits(css: string): string {
  return css.replace(/(\d(?:\.\d+)?)vw\b/g, "$1cqw");
}

function mapSelector(selector: string, scope: string): string {
  const trimmed = selector.trim();
  if (trimmed === ":root" || trimmed === ".site-body" || trimmed === "body" || trimmed === "html") {
    return scope;
  }
  if (trimmed.startsWith(":root ") || trimmed.startsWith(".site-body ")) {
    return `${scope} ${trimmed.slice(trimmed.indexOf(" ") + 1)}`;
  }
  return `${scope} ${trimmed}`;
}

function scopeRule(rule: Rule, scopes: readonly string[]): string {
  const selectors = rule.prelude.split(",").filter((part) => part.trim());
  if (selectors.length === 0 || !rule.body.trim()) return "";
  const mapped = scopes.flatMap((scope) => selectors.map((selector) => mapSelector(selector, scope)));
  return `${mapped.join(",")}{${viewportToContainerUnits(rule.body)}}`;
}

const MEDIA_MAX_WIDTH = /^@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)$/;

/**
 * Prefixes every rule with `scope`. `max-width` media rules apply to the
 * matching device frames; every other at-rule (reduced motion, fonts) is dropped.
 */
export function scopeSiteCss(css: string, scope: string = CANVAS_SCOPE): string {
  const out: string[] = [];
  for (const rule of splitRules(css)) {
    if (!rule.prelude.startsWith("@")) {
      const text = scopeRule(rule, [scope]);
      if (text) out.push(text);
      continue;
    }
    const media = MEDIA_MAX_WIDTH.exec(rule.prelude);
    if (!media) continue;
    const width = Number(media[1]);
    const frames = [
      ...(width >= 820 ? ["tablet"] : []),
      ...(width >= 640 ? ["phone"] : []),
    ];
    if (frames.length === 0) continue;
    const scopes = frames.map((frame) => `${scope}[data-bp="${frame}"]`);
    const inner = splitRules(rule.body)
      .filter((nested) => !nested.prelude.startsWith("@"))
      .map((nested) => scopeRule(nested, scopes))
      .filter(Boolean);
    out.push(...inner);
  }
  return out.join("\n");
}

/** Editor-only rules that cannot change published layout. */
export const CANVAS_CHROME_CSS = `
.sc-canvas{container-type:inline-size}
.sc-canvas .sc-empty-slot{min-height:56px}
.sc-canvas .site-column>.sc-block:last-child>:last-child>:last-child{margin-bottom:0}
`;

/**
 * `lang` and `dir` for the canvas root, as the publisher sets them on `<html>`:
 * the page's `global.lang` (default "en"), right-to-left for RTL languages.
 * `dir` is always explicit so the app's own direction never leaks into the page.
 */
export function canvasLanguage(settings: Record<string, string> | null | undefined): {
  lang: string;
  dir: "ltr" | "rtl";
} {
  const lang = storedPageLanguage(settings?.[PAGE_LANGUAGE_KEY]) ?? DEFAULT_PAGE_LANGUAGE;
  return { lang, dir: isRtlLanguage(lang) ? "rtl" : "ltr" };
}
