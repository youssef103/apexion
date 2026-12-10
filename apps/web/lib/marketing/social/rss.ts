export type FeedItem = {
  guid: string;
  title: string;
  link: string;
  summary: string;
  /** First https image found (enclosure, media:content, media:thumbnail or an <img>), if any. */
  image: string | null;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Decodes entities in one pass, so "&amp;lt;" becomes "&lt;" and not "<". */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#")) {
      const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** XML text: entities are decoded outside CDATA sections, CDATA is taken verbatim. */
function xmlText(raw: string): string {
  let out = "";
  let last = 0;
  for (const m of raw.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)) {
    out += decodeEntities(raw.slice(last, m.index));
    out += m[1] ?? "";
    last = (m.index ?? 0) + m[0].length;
  }
  return out + decodeEntities(raw.slice(last));
}

/** HTML (possibly escaped inside the XML) to plain text. */
function htmlToText(raw: string): string {
  const html = xmlText(raw);
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function rawTag(block: string, name: string): string {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block);
  return m?.[1] ?? "";
}

function plainTag(block: string, name: string): string {
  return xmlText(rawTag(block, name)).trim();
}

function attr(tagText: string, name: string): string {
  const m = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "i").exec(tagText);
  return decodeEntities(m?.[1] ?? m?.[2] ?? "");
}

/** RSS `<link>text</link>`, else the Atom alternate link (never rel="self"/"enclosure"). */
function linkOf(block: string): string {
  const text = plainTag(block, "link");
  if (text) return text;
  let fallback = "";
  for (const m of block.matchAll(/<link\b[^>]*>/gi)) {
    const href = attr(m[0], "href");
    if (!href) continue;
    const rel = attr(m[0], "rel").toLowerCase();
    if (rel === "alternate" || rel === "") return href;
    if (!fallback && rel !== "self" && rel !== "enclosure" && rel !== "edit") fallback = href;
  }
  return fallback;
}

function imageOf(block: string): string | null {
  const candidates: string[] = [];
  for (const m of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    if (/^image\//i.test(attr(m[0], "type")) || /\.(jpe?g|png|gif|webp)(\?|$)/i.test(attr(m[0], "url"))) {
      candidates.push(attr(m[0], "url"));
    }
  }
  for (const m of block.matchAll(/<media:(?:content|thumbnail)\b[^>]*>/gi)) {
    const type = attr(m[0], "type");
    const medium = attr(m[0], "medium");
    if (!type || /^image\//i.test(type) || medium === "image") candidates.push(attr(m[0], "url"));
  }
  const html = xmlText(rawTag(block, "content:encoded") || rawTag(block, "description") || rawTag(block, "content"));
  const img = /<img\b[^>]*\ssrc=["']([^"']+)["']/i.exec(html);
  if (img?.[1]) candidates.push(decodeEntities(img[1]));
  return candidates.find((url) => /^https:\/\//i.test(url) && url.length <= 2000) ?? null;
}

/** Minimal RSS 2.0 / Atom reader; newest item first, capped for safety. */
export function parseFeed(xml: string, max = 20): FeedItem[] {
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((m) => m[0]);
  const items: FeedItem[] = [];
  for (const block of blocks.slice(0, max)) {
    const link = linkOf(block);
    const title = plainTag(block, "title").replace(/\s+/g, " ");
    const guid = plainTag(block, "guid") || plainTag(block, "id") || link || title;
    if (!guid || (!title && !link)) continue;
    items.push({
      guid,
      title,
      link,
      summary: htmlToText(rawTag(block, "description") || rawTag(block, "summary")),
      image: imageOf(block),
    });
  }
  return items;
}

/** Items newer than the last one seen; just the latest item when there is no marker yet. */
export function newItemsSince(items: readonly FeedItem[], lastGuid: string | null): FeedItem[] {
  if (!lastGuid) return items.slice(0, 1);
  const index = items.findIndex((i) => i.guid === lastGuid);
  return index === -1 ? items.slice(0, 3) : items.slice(0, index);
}

/** Replacer functions, so `$&` or `$$` in a title is never read as a replacement pattern. */
export function renderTemplate(template: string, item: FeedItem, maxLength: number): string {
  const text = template
    .replace(/\{\{\s*title\s*\}\}/g, () => item.title)
    .replace(/\{\{\s*link\s*\}\}/g, () => item.link)
    .replace(/\{\{\s*summary\s*\}\}/g, () => item.summary)
    .trim();
  if (text.length <= maxLength) return text;
  let cut = text.slice(0, Math.max(0, maxLength - 1));
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1); // don't split a surrogate pair
  return `${cut}…`;
}
