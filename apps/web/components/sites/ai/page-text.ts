import type { BuilderPage } from "../page-builder-blocks";
import { rewriteLocaleFor } from "./rewrite-logic";
import { collectTranslatable } from "./translate-logic";

/**
 * The visible copy of a page as plain lines, cut at a word boundary to `max`
 * characters. Used as the `content` of an SEO suggestion and as the context of a
 * generated section. Links, ids and style values are never included.
 */
export function pageVisibleText(page: BuilderPage | null, max: number): string {
  if (!page || max <= 0) return "";
  const lines = collectTranslatable(page, { includeLocked: true }).items.map(
    (item) => item.text.replace(/\s+/g, " ").trim(),
  );
  let out = "";
  for (const line of lines) {
    if (!line) continue;
    const next = out ? `${out}\n${line}` : line;
    if (next.length > max) {
      const room = max - (out ? out.length + 1 : 0);
      if (room > 20) {
        const cut = line.slice(0, room);
        const space = cut.lastIndexOf(" ");
        out = `${out ? `${out}\n` : ""}${space > 10 ? cut.slice(0, space) : cut}`;
      }
      break;
    }
    out = next;
  }
  return out;
}

/** The language to ask for: the page's stored language, else guessed from its text. */
export function seoLocale(
  content: string,
  storedLanguage: string | undefined,
): string {
  const stored = (storedLanguage ?? "").trim().toLowerCase();
  if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(stored)) return stored;
  return rewriteLocaleFor(content);
}
