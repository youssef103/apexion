import type { SiteObjectSummary } from "@systemcraft/shared";

/** Pure helpers behind the Sites area list (status, selection, bulk runs). */

export type SiteStatusFilter = "all" | "draft" | "published";
export type SiteRowStatus = "draft" | "published" | "changed";

/** Largest page the list API serves; used when filtering client-side. */
export const SITE_LIST_MAX_PAGE_SIZE = 100;

/**
 * `changed` is a published object whose draft moved on since the last publish
 * (a publish sets `publishedVersion` to the object's current `version`).
 */
export function siteRowStatus(
  item: Pick<SiteObjectSummary, "status" | "version" | "publishedVersion">,
): SiteRowStatus {
  if (item.status !== "published" || item.publishedVersion === null) {
    return "draft";
  }
  return item.version > item.publishedVersion ? "changed" : "published";
}

export function matchesStatusFilter(
  item: Pick<SiteObjectSummary, "status" | "version" | "publishedVersion">,
  filter: SiteStatusFilter,
): boolean {
  if (filter === "all") return true;
  const status = siteRowStatus(item);
  return filter === "draft" ? status === "draft" : status !== "draft";
}

export function totalPagesFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

/** The page to land on after `removed` rows disappear from a list. */
export function pageAfterRemoval(
  page: number,
  total: number,
  removed: number,
  pageSize: number,
): number {
  return Math.min(
    Math.max(1, page),
    totalPagesFor(Math.max(0, total - removed), pageSize),
  );
}

export function paginate<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): { items: T[]; page: number; total: number; totalPages: number } {
  const totalPages = totalPagesFor(items.length, pageSize);
  const current = Math.min(Math.max(1, page), totalPages);
  const start = (current - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: current,
    total: items.length,
    totalPages,
  };
}

// ---------------------------------------------------------------------------
// Selection

export type SelectionState = "none" | "some" | "all";

export function toggleSelection(
  selected: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function selectionState(
  ids: readonly string[],
  selected: ReadonlySet<string>,
): SelectionState {
  if (ids.length === 0) return "none";
  const count = ids.filter((id) => selected.has(id)).length;
  if (count === 0) return "none";
  return count === ids.length ? "all" : "some";
}

/** Select or clear every visible id, leaving ids that are not visible alone. */
export function setVisibleSelection(
  selected: ReadonlySet<string>,
  ids: readonly string[],
  checked: boolean,
): Set<string> {
  const next = new Set(selected);
  for (const id of ids) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

/** Drop ids that are no longer on screen, keeping the same Set when nothing changed. */
export function pruneSelection(
  selected: ReadonlySet<string>,
  visibleIds: readonly string[],
): ReadonlySet<string> {
  const visible = new Set(visibleIds);
  let changed = false;
  const next = new Set<string>();
  for (const id of selected) {
    if (visible.has(id)) next.add(id);
    else changed = true;
  }
  return changed ? next : selected;
}

// ---------------------------------------------------------------------------
// Bulk actions

export type BulkResult = {
  succeeded: string[];
  failed: { id: string; message: string }[];
};

/**
 * Run `run` for every id with bounded concurrency. Never rejects: failures are
 * collected so one bad row does not hide the outcome of the others.
 */
export async function runBulk(
  ids: readonly string[],
  run: (id: string) => Promise<unknown>,
  concurrency = 4,
): Promise<BulkResult> {
  const result: BulkResult = { succeeded: [], failed: [] };
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++]!;
      try {
        await run(id);
        result.succeeded.push(id);
      } catch (error) {
        result.failed.push({
          id,
          message: error instanceof Error ? error.message : "",
        });
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, ids.length) }, worker),
  );
  return result;
}

export function formatSiteDate(value: string, locale?: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(locale, { dateStyle: "medium" });
}
