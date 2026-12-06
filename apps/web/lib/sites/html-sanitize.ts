/**
 * Allowlist HTML sanitizer for owner-authored blog content that is published
 * on the app's own origin.
 *
 * The input is never echoed: it is tokenised and the output is re-serialised
 * only from allowlisted tags and attributes, with every text run and attribute
 * value escaped. Anything unknown is dropped (its text content is kept, except
 * for elements whose content is code or foreign markup). Output tags are always
 * balanced, so content can never leak into the surrounding page.
 */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "sup",
  "sub",
  "blockquote",
  "a",
  "hr",
  "img",
  "code",
  "pre",
  "figure",
  "figcaption",
  "span",
  "div",
]);

const VOID_TAGS = new Set(["br", "hr", "img"]);

/** Tags rewritten to an allowed one so document structure survives. */
const TAG_ALIASES: Record<string, string> = {
  h1: "h2",
  h5: "h4",
  h6: "h4",
  strike: "s",
};

/** Elements whose content is raw text/code: skipped up to their closing tag. */
const RAW_TEXT_TAGS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
]);

/** Elements whose whole subtree is dropped (foreign or embedded content). */
const SKIP_SUBTREE_TAGS = new Set([
  "svg",
  "math",
  "template",
  "object",
  "applet",
  "select",
  "head",
]);

const MAX_DEPTH = 64;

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
  nbsp: "\u00a0",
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

/** Decodes character references the way a browser would before URL parsing. */
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,6});?|#(\d{1,7});?|([A-Za-z][A-Za-z0-9]{1,31});?)/g,
    (whole, hex?: string, dec?: string, name?: string) => {
      if (hex !== undefined || dec !== undefined) {
        const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec!, 10);
        if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
          return "\ufffd";
        return String.fromCodePoint(code);
      }
      return NAMED_ENTITIES[name!.toLowerCase()] ?? whole;
    },
  );
}

/** True for code points a URL parser trims or ignores at the ends of a value. */
function isIgnorableEdge(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    code <= 0x20 ||
    (code >= 0x7f && code <= 0xa0) ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200f) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000 ||
    code === 0xfeff
  );
}

/** Strips what browsers ignore inside a URL so scheme tricks cannot hide. */
function cleanUrl(raw: string): string {
  // Tabs and newlines are removed anywhere; controls and spaces at the ends.
  const chars = [...decodeEntities(raw).replace(/[\t\n\r]/g, "")];
  let start = 0;
  let end = chars.length;
  while (start < end && isIgnorableEdge(chars[start]!)) start += 1;
  while (end > start && isIgnorableEdge(chars[end - 1]!)) end -= 1;
  return chars.slice(start, end).join("");
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

function isSingleSlashRoot(url: string): boolean {
  return url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\");
}

/** An http(s)/mailto/tel URL, a `#anchor`, or a relative path. Else `null`. */
export function safeHref(raw: string): string | null {
  const url = cleanUrl(raw);
  if (!url || url.length > 2048 || CONTROL_CHARS.test(url)) return null;
  if (/^[/\\][/\\]/.test(url) || url.startsWith("\\") || url.startsWith("/\\"))
    return null;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(url);
  if (scheme) {
    return ["http", "https", "mailto", "tel"].includes(scheme[1]!.toLowerCase())
      ? url
      : null;
  }
  // No scheme: whatever precedes the first `/ ? #` must not hide one.
  const head = url.split(/[/?#]/, 1)[0]!;
  if (head.includes(":") || head.includes("&") || head.includes("\\"))
    return null;
  return url;
}

/** An https URL or a root-relative path. Else `null`. */
export function safeImageSrc(raw: string): string | null {
  const url = cleanUrl(raw);
  if (!url || url.length > 2048 || CONTROL_CHARS.test(url)) return null;
  if (/^https:\/\/[^\s/\\]/i.test(url)) return url;
  if (isSingleSlashRoot(url)) return url;
  return null;
}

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
    // A leading `=` is part of the name, as in browsers.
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

function cleanAttributes(
  name: string,
  attrs: Map<string, string>,
): { out: string; drop: boolean } {
  let out = "";
  const dir = attrs.get("dir")?.trim().toLowerCase();
  if (dir === "ltr" || dir === "rtl" || dir === "auto") out += ` dir="${dir}"`;
  const title = attrs.get("title");
  if (title && (name === "a" || name === "img")) {
    out += ` title="${escapeAttr(decodeEntities(title).slice(0, 300))}"`;
  }
  switch (name) {
    case "a": {
      const href = attrs.get("href");
      const safe = href === undefined ? null : safeHref(href);
      if (safe) {
        out += ` href="${escapeAttr(safe)}"`;
        if (attrs.get("target")?.trim().toLowerCase() === "_blank") {
          out += ' target="_blank"';
        }
      }
      // Always forced, even without an href, so no link can keep an opener.
      out += ' rel="noopener noreferrer"';
      break;
    }
    case "img": {
      const src = attrs.get("src");
      const safe = src === undefined ? null : safeImageSrc(src);
      if (!safe) return { out: "", drop: true };
      out += ` src="${escapeAttr(safe)}"`;
      out += ` alt="${escapeAttr(decodeEntities(attrs.get("alt") ?? "").slice(0, 500))}"`;
      for (const key of ["width", "height"]) {
        const value = attrs.get(key)?.trim();
        if (value && /^\d{1,4}$/.test(value) && Number(value) > 0) {
          out += ` ${key}="${value}"`;
        }
      }
      break;
    }
    case "code":
    case "pre": {
      const cls = attrs.get("class")?.trim();
      if (cls && /^language-[A-Za-z0-9_+#-]{1,30}$/.test(cls)) {
        out += ` class="${cls}"`;
      }
      break;
    }
    case "ol": {
      const start = attrs.get("start")?.trim();
      if (start && /^\d{1,6}$/.test(start)) out += ` start="${start}"`;
      break;
    }
    default:
      break;
  }
  return { out, drop: false };
}

/** Index just after the end of a raw-text element, or the end of input. */
function skipRawText(html: string, from: number, name: string): number {
  const re = new RegExp(`</${name}(?=[\\s/>])`, "gi");
  re.lastIndex = from;
  const match = re.exec(html);
  if (!match) return html.length;
  const close = html.indexOf(">", match.index);
  return close === -1 ? html.length : close + 1;
}

/** Index just after the matching close of a skipped subtree, tracking nesting. */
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

export function sanitizeHtml(input: string): string {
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
    const name = TAG_ALIASES[tag.name] ?? tag.name;
    if (!tag.closing) {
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

/** Plain text of sanitized HTML, whitespace-collapsed and capped. */
export function sanitizedHtmlToText(html: string, max = 160): string {
  const text = html
    .replace(/<\/(p|div|h[2-4]|li|blockquote|pre|figcaption)>|<br>|<hr>/g, " ")
    .replace(/<[^>]*>/g, "");
  const decoded = decodeEntities(text).replace(/\s+/g, " ").trim();
  if (decoded.length <= max) return decoded;
  const cut = decoded.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
}
