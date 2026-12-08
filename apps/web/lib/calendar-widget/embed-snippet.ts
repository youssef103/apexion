export const CALENDAR_EMBED_SCRIPT_URL = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/calendar-embed.js`;

function attribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Floating (or saved-mode) widget: type and position come from the saved settings. */
export function calendarEmbedSnippet(
  scriptUrl: string,
  widgetId: string,
): string {
  return [
    "<script",
    `  src="${attribute(scriptUrl)}"`,
    `  data-calendar-widget="${attribute(widgetId)}"`,
    "  async",
    "></script>",
  ].join("\n");
}

/** Inline widget: renders where the placeholder sits and grows with its content. */
export function calendarInlineEmbedSnippet(
  scriptUrl: string,
  widgetId: string,
): string {
  return [
    `<div data-systemcraft-calendar-inline="${attribute(widgetId)}"></div>`,
    `<script src="${attribute(scriptUrl)}" async></script>`,
  ].join("\n");
}

/** The placeholder the published-Sites route swaps for each response's CSP nonce. */
export const SITE_SNAPSHOT_NONCE_PLACEHOLDER = "__SC_NONCE__";

/**
 * Markup for a published Sites page. Its CSP only runs nonce-stamped scripts,
 * so the loader tag carries the snapshot nonce placeholder; the page's CSP
 * must also allow the app origin in `frame-src`.
 */
export function calendarSiteEmbedSnippet(
  scriptUrl: string,
  widgetId: string,
  display: "floating" | "inline",
): string {
  const script = `<script nonce="${SITE_SNAPSHOT_NONCE_PLACEHOLDER}" src="${attribute(scriptUrl)}"`;
  return display === "inline"
    ? `<div data-systemcraft-calendar-inline="${attribute(widgetId)}"></div>${script} async></script>`
    : `${script} data-calendar-widget="${attribute(widgetId)}" async></script>`;
}
