import { sanitizeHtml } from "@/lib/sites/html-sanitize";

/**
 * Sanitizer for the HTML of an email an owner writes in the composer. It runs
 * on the server before the HTML is stored or sent, and again wherever it is
 * rendered, so stored HTML is never trusted.
 *
 * The blog sanitizer (`lib/sites/html-sanitize.ts`) tokenises the input and
 * re-serialises only allowlisted tags with escaped text and attributes; that
 * output is canonical, so this module narrows it to what an email needs with
 * a second, simple pass: paragraphs, line breaks, bold, italic, underline,
 * lists, headings 1 to 3 (h1 arrives as h2), quotes, rules and http(s)/mailto
 * links. Everything else (images, `style`, classes, ids, forms, frames,
 * scripts, data: URLs) is gone, and its text stays.
 */

const KEEP = new Set([
  "p",
  "br",
  "strong",
  "em",
  "u",
  "ul",
  "ol",
  "li",
  "a",
  "h1",
  "h2",
  "h3",
  "blockquote",
  "hr",
]);

const RENAME: Record<string, string> = { b: "strong", i: "em", h4: "p" };

const VOID = new Set(["br", "hr"]);

// The canonical output escapes `>` inside attribute values, so a tag never
// contains one before its end.
const TAG = /<(\/?)([a-z][a-z0-9]*)((?:\s[^>]*)?)>/g;

const LINK_HREF = /\shref="([^"]*)"/;

function isAllowedLink(href: string): boolean {
  return href.length <= 2048 && /^(?:https?:\/\/|mailto:)/i.test(href);
}

export function sanitizeEmailHtml(input: string): string {
  const anchors: boolean[] = [];
  return sanitizeHtml(input).replace(
    TAG,
    (_whole, slash: string, rawName: string, attrs: string) => {
      const name = RENAME[rawName] ?? rawName;
      if (!KEEP.has(name)) return "";
      if (VOID.has(name)) return slash ? "" : `<${name}>`;
      if (name === "a") {
        if (slash) return anchors.pop() ? "</a>" : "";
        const href = LINK_HREF.exec(attrs)?.[1];
        const ok = href !== undefined && isAllowedLink(href);
        anchors.push(ok);
        return ok
          ? `<a href="${href}" target="_blank" rel="noopener noreferrer">`
          : "";
      }
      return `<${slash}${name}>`;
    },
  );
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decode(value: string): string {
  return value.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,6})|#(\d{1,7})|([A-Za-z]{2,6}));/g,
    (whole, hex?: string, dec?: string, name?: string) => {
      if (hex !== undefined || dec !== undefined) {
        const code = hex !== undefined ? parseInt(hex, 16) : Number(dec);
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : "";
      }
      return NAMED[name!.toLowerCase()] ?? whole;
    },
  );
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, "");
}

/**
 * The plain-text alternative of sanitized email HTML: blocks become
 * paragraphs, list items get a dash or a number, and a link whose text is not
 * its address is followed by the address in brackets.
 */
export function emailHtmlToText(html: string): string {
  const withLinks = html.replace(
    /<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g,
    (_whole, href: string, inner: string) => {
      const label = stripTags(inner).trim();
      const url = decode(href);
      const bare = url.replace(/^mailto:/i, "");
      return label === url || label === bare ? label : `${label} (${url})`;
    },
  );
  // The editor wraps each list item's text in a paragraph.
  const withLists = withLinks
    .replace(/<li>\s*<p>/g, "<li>")
    .replace(/<\/p>\s*<\/li>/g, "</li>")
    .replace(/<ol>([\s\S]*?)<\/ol>/g, (_whole, items: string) => {
      let n = 0;
      return `${items.replace(/<li>/g, () => `\n${(n += 1)}. `)}\n\n`;
    })
    .replace(/<li>/g, "\n- ");
  const text = decode(
    stripTags(
      withLists
        .replace(/<br>/g, "\n")
        .replace(/<hr>/g, "\n---\n")
        .replace(/<\/(?:p|h[1-3]|blockquote)>/g, "\n\n")
        .replace(/<\/li>/g, "")
        .replace(/<\/(?:ul|ol)>/g, "\n\n"),
    ),
  );
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when sanitized email HTML holds nothing a recipient would read. */
export function isEmailHtmlEmpty(html: string): boolean {
  return emailHtmlToText(html) === "" && !/<hr>/.test(html);
}
