import { safeHref, safeImageSrc } from "@/lib/sites/html-sanitize";

/**
 * Allowlist sanitizer for an email's rendered HTML, used only to show a
 * preview page.
 *
 * The blog sanitizer (`lib/sites/html-sanitize.ts`) drops tables and every
 * `style` attribute, which is the whole of an email's layout, so a preview run
 * through it would look nothing like the email. This one keeps layout (tables,
 * inline styles, a vetted `<style>` block) and removes everything that could
 * run or fetch: scripts, event handlers, forms, frames, `javascript:` links,
 * and any CSS that can load a resource (`url()`, `@import`) or cover the page.
 *
 * It is defense in depth. The preview page also ships a CSP without scripts
 * (and, from the server route, a sandbox), so a gap here is not enough to run
 * code. The output is rebuilt from tokens, never echoed, and always balanced.
 */

const ALLOWED_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "caption",
  "center",
  "code",
  "col",
  "colgroup",
  "del",
  "div",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

const VOID_TAGS = new Set(["br", "hr", "img", "col"]);

/** Content is raw text or code: skipped up to the closing tag. */
const RAW_TEXT_TAGS = new Set([
  "script",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
]);

/** The whole subtree is foreign or embedded content. */
const SKIP_SUBTREE_TAGS = new Set([
  "svg",
  "math",
  "template",
  "object",
  "applet",
  "select",
  "form",
  "audio",
  "video",
  "canvas",
]);

const MAX_DEPTH = 64;
const MAX_STYLE_BLOCK = 20_000;

const ENTITY =
  /^&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  colon: ":",
  tab: "\t",
  newline: "\n",
  nbsp: " ",
  lpar: "(",
  rpar: ")",
  sol: "/",
  bsol: "\\",
  num: "#",
  period: ".",
  comma: ",",
  semi: ";",
  excl: "!",
  quest: "?",
  equals: "=",
  percnt: "%",
};

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeText(value: string): string {
  return value.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escapes raw text while keeping well-formed entities such as `&amp;` intact. */
function textRun(raw: string): string {
  let out = "";
  let start = 0;
  for (let i = raw.indexOf("&"); i !== -1; i = raw.indexOf("&", i + 1)) {
    out += escapeText(raw.slice(start, i));
    const match = ENTITY.exec(raw.slice(i, i + 40));
    if (match) {
      out += match[0];
      i += match[0].length - 1;
      start = i + 1;
    } else {
      out += "&amp;";
      start = i + 1;
    }
  }
  return out + escapeText(raw.slice(start));
}

/** Decodes character references the way a browser would before it reads a value. */
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,6});?|#(\d{1,7});?|([A-Za-z][A-Za-z0-9]{1,31});?)/g,
    (whole, hex?: string, dec?: string, name?: string) => {
      if (hex !== undefined || dec !== undefined) {
        const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec!, 10);
        if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
          return "�";
        return String.fromCodePoint(code);
      }
      return NAMED_ENTITIES[name!.toLowerCase()] ?? whole;
    },
  );
}

// ---------------------------------------------------------------------------
// CSS

/** Declarations that could place content over the preview chrome. */
const BLOCKED_PROPERTIES = new Set([
  "position",
  "top",
  "left",
  "right",
  "bottom",
  "inset",
  "z-index",
  "content",
  "behavior",
  "-moz-binding",
  "-webkit-appearance",
]);

/** A value that can fetch, run, or escape its declaration. */
const UNSAFE_CSS_VALUE =
  /url\s*\(|image-set|expression|javascript|vbscript|behavior|binding|[\\<>@{}]|\/\*|\*\//i;

/** An inline style rebuilt from safe declarations only. Empty when none are. */
export function sanitizeInlineStyle(raw: string): string {
  const decoded = decodeEntities(raw);
  const kept: string[] = [];
  for (const declaration of decoded.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .trim();
    if (!/^-?[a-z][a-z-]{1,40}$/.test(property)) continue;
    if (BLOCKED_PROPERTIES.has(property)) continue;
    if (!value || value.length > 300 || UNSAFE_CSS_VALUE.test(value)) continue;
    kept.push(`${property}:${value}`);
  }
  return kept.join(";");
}

/** A `<style>` body, or null when anything in it could load or cover content. */
function sanitizeStyleBlock(raw: string): string | null {
  const css = decodeEntities(raw)
    .replace(/\u0000/g, "")
    .trim();
  if (!css || css.length > MAX_STYLE_BLOCK) return null;
  if (/[<\\]|\/\*|@(?:import|charset|namespace|font-face)\b/i.test(css))
    return null;
  if (/url\s*\(|image-set|expression|behavior|binding/i.test(css)) return null;
  if (/(?:position|z-index|inset)\s*:/i.test(css)) return null;
  return css;
}

// ---------------------------------------------------------------------------
// Tokenising

type RawTag = {
  name: string;
  closing: boolean;
  selfClosing: boolean;
  attrs: Map<string, string>;
  end: number;
};

/** Parses a tag starting at `<` (already known to be followed by a letter or `/`+letter). */
function readTag(html: string, start: number): RawTag | null {
  let i = start + 1;
  const closing = html[i] === "/";
  if (closing) i += 1;
  const nameStart = i;
  while (i < html.length && !/[\s/>]/.test(html[i]!)) i += 1;
  const name = html.slice(nameStart, i).toLowerCase();
  const attrs = new Map<string, string>();
  let selfClosing = false;
  for (;;) {
    while (i < html.length && /[\s/]/.test(html[i]!)) {
      if (html[i] === "/" && html[i + 1] === ">") selfClosing = true;
      i += 1;
    }
    if (i >= html.length) return null; // unterminated tag: dropped
    if (html[i] === ">") {
      return { name, closing, selfClosing, attrs, end: i + 1 };
    }
    const attrStart = i;
    i += 1;
    while (i < html.length && !/[\s/>=]/.test(html[i]!)) i += 1;
    const attrName = html.slice(attrStart, i).toLowerCase();
    while (i < html.length && /\s/.test(html[i]!)) i += 1;
    let value = "";
    if (html[i] === "=") {
      i += 1;
      while (i < html.length && /\s/.test(html[i]!)) i += 1;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close === -1) return null; // unterminated quote: dropped
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        const valueStart = i;
        while (i < html.length && !/[\s>]/.test(html[i]!)) i += 1;
        value = html.slice(valueStart, i);
      }
    }
    // First occurrence wins, like the HTML parser.
    if (!attrs.has(attrName)) attrs.set(attrName, value);
  }
}

function skipRawText(html: string, from: number, name: string): number {
  const re = new RegExp(`</${name}(?=[\\s/>])`, "gi");
  re.lastIndex = from;
  const match = re.exec(html);
  if (!match) return html.length;
  const close = html.indexOf(">", match.index);
  return close === -1 ? html.length : close + 1;
}

function skipSubtree(html: string, from: number, name: string): number {
  let depth = 1;
  let i = from;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) return html.length;
    if (/[A-Za-z/]/.test(html[lt + 1] ?? "")) {
      const tag = readTag(html, lt);
      if (!tag) return html.length;
      if (tag.name === name) {
        if (tag.closing) depth -= 1;
        else if (!tag.selfClosing) depth += 1;
        if (depth === 0) return tag.end;
      }
      i = tag.end;
    } else {
      i = lt + 1;
    }
  }
  return html.length;
}

/** Index just after a comment, doctype, CDATA or processing instruction. */
function skipMarkup(html: string, lt: number): number {
  if (html.startsWith("<!--", lt)) {
    const body = lt + 4;
    if (html[body] === ">") return body + 1;
    if (html.startsWith("->", body)) return body + 2;
    const re = /--!?>/g;
    re.lastIndex = body;
    const match = re.exec(html);
    return match ? match.index + match[0].length : html.length;
  }
  const close = html.indexOf(">", lt);
  return close === -1 ? html.length : close + 1;
}

// ---------------------------------------------------------------------------
// Attributes

const LENGTH = /^\d{1,4}%?$/;
const SMALL_INT = /^\d{1,3}$/;
const COLOR = /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/;

function cleanAttributes(
  name: string,
  attrs: Map<string, string>,
): { out: string; drop: boolean } {
  let out = "";
  const enumerated = (key: string, allowed: readonly string[]) => {
    const value = attrs.get(key)?.trim().toLowerCase();
    if (value && allowed.includes(value)) out += ` ${key}="${value}"`;
  };
  const matching = (key: string, pattern: RegExp) => {
    const value = attrs.get(key)?.trim();
    if (value && pattern.test(value)) out += ` ${key}="${value}"`;
  };

  enumerated("dir", ["ltr", "rtl", "auto"]);
  enumerated("align", ["left", "right", "center", "justify"]);
  enumerated("valign", ["top", "middle", "bottom", "baseline"]);
  enumerated("role", ["presentation", "none"]);
  enumerated("aria-hidden", ["true", "false"]);
  matching("lang", /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/);
  matching("class", /^[\w -]{1,200}$/);
  matching("bgcolor", COLOR);
  const title = attrs.get("title");
  if (title) {
    out += ` title="${escapeAttr(decodeEntities(title).slice(0, 300))}"`;
  }
  const style = attrs.get("style");
  if (style) {
    const clean = sanitizeInlineStyle(style);
    if (clean) out += ` style="${escapeAttr(clean)}"`;
  }

  switch (name) {
    case "a": {
      const href = attrs.get("href");
      const safe = href === undefined ? null : safeHref(href);
      if (safe) out += ` href="${escapeAttr(safe)}"`;
      // A preview must never navigate itself away or hand out an opener.
      out += ' target="_blank" rel="noopener noreferrer"';
      break;
    }
    case "img": {
      const src = attrs.get("src");
      const safe = src === undefined ? null : safeImageSrc(src);
      if (!safe) return { out: "", drop: true };
      out += ` src="${escapeAttr(safe)}"`;
      out += ` alt="${escapeAttr(decodeEntities(attrs.get("alt") ?? "").slice(0, 500))}"`;
      matching("width", LENGTH);
      matching("height", LENGTH);
      break;
    }
    case "table":
      matching("width", LENGTH);
      matching("height", LENGTH);
      matching("border", SMALL_INT);
      matching("cellpadding", SMALL_INT);
      matching("cellspacing", SMALL_INT);
      break;
    case "td":
    case "th":
      matching("width", LENGTH);
      matching("height", LENGTH);
      matching("colspan", SMALL_INT);
      matching("rowspan", SMALL_INT);
      break;
    case "col":
      matching("width", LENGTH);
      break;
    default:
      break;
  }
  return { out, drop: false };
}

// ---------------------------------------------------------------------------

/**
 * Rebuilds `input` from allowlisted tags and attributes. Unknown tags are
 * removed but their text stays; scripts, frames, forms and foreign content are
 * removed with everything inside.
 */
export function sanitizeEmailPreviewHtml(input: string): string {
  const html = input.replace(/\u0000/g, "");
  let out = "";
  const stack: string[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out += textRun(html.slice(i));
      break;
    }
    if (lt > i) out += textRun(html.slice(i, lt));
    const next = html[lt + 1] ?? "";
    if (next === "!" || next === "?") {
      i = skipMarkup(html, lt);
      continue;
    }
    const startsTag =
      /[A-Za-z]/.test(next) ||
      (next === "/" && /[A-Za-z]/.test(html[lt + 2] ?? ""));
    if (!startsTag) {
      out += "&lt;";
      i = lt + 1;
      continue;
    }
    const tag = readTag(html, lt);
    if (!tag) break; // unterminated tag swallows the rest, as in browsers
    i = tag.end;
    if (!tag.closing) {
      if (tag.name === "style") {
        const close = skipRawText(html, i, "style");
        const closeAt = html.toLowerCase().indexOf("</style", i);
        const body = closeAt === -1 ? html.slice(i) : html.slice(i, closeAt);
        const css = sanitizeStyleBlock(body);
        if (css) out += `<style>${css}</style>`;
        i = close;
        continue;
      }
      if (RAW_TEXT_TAGS.has(tag.name)) {
        i = skipRawText(html, i, tag.name);
        continue;
      }
      if (tag.name === "plaintext") break;
      if (SKIP_SUBTREE_TAGS.has(tag.name)) {
        if (!tag.selfClosing) i = skipSubtree(html, i, tag.name);
        continue;
      }
    }
    const name = tag.name;
    if (!ALLOWED_TAGS.has(name)) continue; // dropped, children stay as text
    if (tag.closing) {
      if (VOID_TAGS.has(name)) continue;
      const at = stack.lastIndexOf(name);
      if (at === -1) continue;
      while (stack.length > at) out += `</${stack.pop()}>`;
      continue;
    }
    const { out: attrs, drop } = cleanAttributes(name, tag.attrs);
    if (drop) continue;
    if (VOID_TAGS.has(name)) {
      out += `<${name}${attrs}>`;
      continue;
    }
    if (stack.length >= MAX_DEPTH) continue;
    stack.push(name);
    out += `<${name}${attrs}>`;
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}
