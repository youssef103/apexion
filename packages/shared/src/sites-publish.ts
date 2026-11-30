import type { SiteKind } from "./schemas/sites.ts";

const PUBLISHABLE_SITE_KINDS: ReadonlySet<SiteKind> = new Set([
  "funnels",
  "websites",
  "blogs",
  "forms",
  "surveys",
  "quizzes",
]);

export function isPublishableSiteKind(kind: SiteKind): boolean {
  return PUBLISHABLE_SITE_KINDS.has(kind);
}

/**
 * Pure publish fence. The handler compares the version it read with the one
 * the caller expects; the database repeats the check under a transaction and
 * a revision compare-and-swap before writing any snapshot.
 */
export function canPublishVersion(
  currentVersion: number,
  expectedVersion: number,
): boolean {
  return (
    Number.isInteger(currentVersion) &&
    Number.isInteger(expectedVersion) &&
    currentVersion === expectedVersion
  );
}
export function publishedSitePath(
  workspaceId: string,
  kind: SiteKind,
  slug: string,
): string {
  return `/s/${encodeURIComponent(workspaceId)}/${kind}/${encodeURIComponent(slug)}`;
}

export function nextAvailableSiteSlug(
  base: string,
  pages: readonly { slug: string }[],
): string {
  const used = new Set(pages.map(({ slug }) => slug));
  const stem = base.slice(0, 120).replace(/-+$/, "");
  let slug = stem;
  for (let count = 2; used.has(slug); count += 1) {
    const suffix = `-${count}`;
    slug = stem.slice(0, 120 - suffix.length).replace(/-+$/, "") + suffix;
  }
  return slug;
}
