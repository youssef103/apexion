/**
 * Opens a preview in a new tab without being treated as a pop-up.
 *
 * Browsers only allow `window.open` inside the click that caused it, so a
 * preview that first has to save must claim the tab synchronously, then point
 * it at the preview once the save finished.
 */

export type PreviewTab = {
  closed: boolean;
  opener: unknown;
  location: { replace(url: string): void };
  document: { title: string; body: { textContent: string | null } | null };
};

export type PreviewOpenResult =
  /** Opened, and every pending change was saved first. */
  | "opened"
  /** Opened, but saving failed, so the preview may miss the latest edits. */
  | "opened-unsaved"
  /** The browser refused to open a tab. Nothing was navigated. */
  | "blocked"
  /** The tab was closed while saving. */
  | "closed";

export async function openPreviewInNewTab({
  href,
  flush,
  openTab,
  loadingText,
}: {
  /** Absolute or origin-relative preview address. */
  href: string;
  /** Saves pending edits; resolves false when they could not be saved. */
  flush: () => Promise<boolean>;
  /** Must be called synchronously from the click handler. */
  openTab: () => PreviewTab | null;
  loadingText: string;
}): Promise<PreviewOpenResult> {
  const tab = openTab();
  if (!tab) return "blocked";
  try {
    // The blank tab is ours until it navigates; cut the link back to the editor.
    tab.opener = null;
    tab.document.title = loadingText;
    if (tab.document.body) tab.document.body.textContent = loadingText;
  } catch {
    // Cosmetic only.
  }
  let saved: boolean;
  try {
    saved = await flush();
  } catch {
    saved = false;
  }
  if (tab.closed) return "closed";
  tab.location.replace(href);
  return saved ? "opened" : "opened-unsaved";
}
