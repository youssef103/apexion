import { isPublishableSiteKind, type SiteKind } from "@systemcraft/shared";

/**
 * URL helpers and visibility rules for Sites previews. Client safe: no server
 * imports, so editor buttons, list menus and the route share one definition.
 *
 * A draft preview lives under `/s/preview/<object id>`. It is authenticated and
 * workspace scoped by the route; the published address `/s/<workspace>/...`
 * stays the only public one.
 */

export type PreviewPublishState = "draft" | "live" | "changed";

/**
 * Kinds the publisher can render. Stores render a plain product list; webinars,
 * QR codes, chat widgets, portals, analytics and WordPress have no page output,
 * so they get no preview control at all rather than a dead one.
 */
const PREVIEWABLE_SITE_KINDS: ReadonlySet<SiteKind> = new Set([
  "funnels",
  "websites",
  "blogs",
  "forms",
  "surveys",
  "quizzes",
  "stores",
]);

export function isPreviewableSiteKind(kind: SiteKind): boolean {
  return PREVIEWABLE_SITE_KINDS.has(kind);
}

const PREVIEW_ROOT = "/s/preview";

/**
 * Same-origin path of the draft preview. `page` selects one funnel step,
 * website page or blog post by slug; without it the first page is shown.
 */
export function sitePreviewPath(
  objectId: string,
  options: { page?: string } = {},
): string {
  const base = `${PREVIEW_ROOT}/${encodeURIComponent(objectId)}`;
  return options.page
    ? `${base}?page=${encodeURIComponent(options.page)}`
    : base;
}

/**
 * Same-origin path that redirects to the object's published address after the
 * route checked the caller's workspace. It lets a list row link to the live
 * page without knowing the workspace id.
 */
export function siteLiveRedirectPath(objectId: string): string {
  return `${PREVIEW_ROOT}/${encodeURIComponent(objectId)}?live=1`;
}

/** Publish state of a list row from its version numbers. */
export function summaryPublishState(item: {
  version: number;
  publishedVersion: number | null;
}): PreviewPublishState {
  if (item.publishedVersion === null) return "draft";
  return item.publishedVersion === item.version ? "live" : "changed";
}

export type PreviewControls = {
  /** Show "Preview": the current draft, in a new tab. */
  preview: boolean;
  /** Show "View live": the published page, in a new tab. */
  live: boolean;
};

/**
 * Drafts always get Preview. A published object gets View live, and Preview as
 * well once the draft differs from what is live (so the two never mean the
 * same thing).
 */
export function previewControls(
  kind: SiteKind,
  state: PreviewPublishState,
): PreviewControls {
  const previewable = isPreviewableSiteKind(kind);
  if (!isPublishableSiteKind(kind)) {
    return { preview: previewable, live: false };
  }
  return {
    preview: previewable && state !== "live",
    live: state !== "draft",
  };
}
