/**
 * A tiny reader for CalDAV multistatus answers. It only needs tag text and
 * attributes by local name, so it skips namespaces and never builds a tree.
 */

export function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, inner: string) => inner)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&amp;/g, "&");
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Inner XML of the first `<name>` element, ignoring any namespace prefix. */
export function inner(xml: string, name: string): string | null {
  const open = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?(/?)>`, "i").exec(
    xml,
  );
  if (!open) return null;
  if (open[1] === "/") return "";
  const start = open.index + open[0].length;
  const close = new RegExp(`</(?:[\\w-]+:)?${name}\\s*>`, "i");
  const rest = xml.slice(start);
  const end = close.exec(rest);
  return end ? rest.slice(0, end.index) : null;
}

/** True when an element with this local name appears anywhere in the xml. */
export function has(xml: string, name: string): boolean {
  return new RegExp(`<(?:[\\w-]+:)?${name}(?:[\\s/>])`, "i").test(xml);
}

export type MultiStatusResponse = {
  href: string;
  /** HTTP status of the propstat that carried the data (200 when fine). */
  ok: boolean;
  xml: string;
};

export function multistatus(xml: string): MultiStatusResponse[] {
  const out: MultiStatusResponse[] = [];
  const pattern =
    /<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response\s*>/gi;
  for (const match of xml.matchAll(pattern)) {
    const body = match[1] ?? "";
    const href = inner(body, "href");
    if (href === null) continue;
    const statuses = [
      ...body.matchAll(/<(?:[\w-]+:)?status>\s*HTTP\/[\d.]+\s+(\d{3})/gi),
    ].map((entry) => entry[1]);
    out.push({
      href: decodeXml(href.trim()),
      ok: statuses.length === 0 || statuses.some((status) => status === "200"),
      xml: body,
    });
  }
  return out;
}
