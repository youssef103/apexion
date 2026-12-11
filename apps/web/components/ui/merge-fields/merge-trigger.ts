import type { MergeCatalogGroup, MergeCatalogItem } from "@systemcraft/shared";

/** Longest search text after `{{` that still counts as someone typing a field. */
const MAX_QUERY = 60;

export type MergeTrigger = {
  /** Where the `{{` starts. */
  start: number;
  /** Where the text to replace ends: the caret, or past a `}}` right after it. */
  end: number;
  /** What was typed after `{{`, e.g. `first`. */
  query: string;
};

/**
 * Whether the caret is inside an unfinished `{{` (nothing closed it, no line
 * break since), which is when the field list opens. Returns the span to
 * replace and the text to filter by.
 */
export function findMergeTrigger(
  value: string,
  caret: number,
): MergeTrigger | null {
  const before = value.slice(0, caret);
  const start = before.lastIndexOf("{{");
  if (start < 0) return null;
  const query = before.slice(start + 2);
  if (query.length > MAX_QUERY || /[}\n\r|]/.test(query)) return null;
  const end = value.startsWith("}}", caret) ? caret + 2 : caret;
  return { start, end, query: query.trimStart() };
}

export type MergeSuggestion = {
  item: MergeCatalogItem;
  label: string;
  group: MergeCatalogGroup["id"];
};

/**
 * The fields whose label, token or sample contains every word typed, in
 * catalog order (contact fields first). An empty query lists all of them.
 */
export function filterMergeSuggestions(
  groups: readonly MergeCatalogGroup[],
  query: string,
  labelOf: (item: MergeCatalogItem) => string,
): MergeSuggestion[] {
  const words = query
    .toLowerCase()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return groups.flatMap((group) =>
    group.items.flatMap((item) => {
      const label = labelOf(item);
      const haystack = `${label} ${item.id} ${item.sample ?? ""}`.toLowerCase();
      return words.every((word) => haystack.includes(word))
        ? [{ item, label, group: group.id }]
        : [];
    }),
  );
}
