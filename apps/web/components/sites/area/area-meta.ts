import {
  SITE_AREAS,
  type SiteKind,
  type SiteObjectSummary,
} from "@systemcraft/shared";

export function areaFor(kind: SiteKind) {
  return SITE_AREAS.find((area) => area.kind === kind)!;
}

export type CreateSource = "blank" | "ai" | "templates";

/**
 * Extension points the page can pass to `SitesAreaScreen`. Nothing here is
 * required: without them the create dialog only offers a blank item and the
 * "Upload to templates" row action stays disabled.
 */
export type SitesAreaExtensions = {
  /**
   * Create an item from a non-blank source. Resolve with the new object's id
   * (the screen navigates to it) or `null` to fall back to a blank item.
   * When provided, the "Build with AI" / "From templates" options are enabled.
   */
  onCreateFrom?: (
    source: Exclude<CreateSource, "blank">,
    input: { kind: SiteKind; name: string; folderId: string | null },
  ) => Promise<string | null>;
  /** Save a row as a reusable template. Enables the row action when set. */
  onSaveAsTemplate?: (item: SiteObjectSummary) => void;
};
