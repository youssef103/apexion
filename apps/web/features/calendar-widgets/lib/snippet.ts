import type { CalendarWidgetMode } from "@systemcraft/shared";

export const CALENDAR_EMBED_SCRIPT_PATH = "/calendar-embed.js";
export const CALENDAR_WIDGET_PAGE_PATH = "/calendar-widget";

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/**
 * The install snippet for one widget. Inline widgets need a placeholder where
 * the calendar renders; both types load the same script.
 */
export function calendarWidgetSnippet({
  origin,
  widgetId,
  mode,
}: {
  origin: string;
  widgetId: string;
  mode: CalendarWidgetMode;
}): string {
  const id = escapeAttribute(widgetId);
  const script = [
    "<script",
    `  src="${escapeAttribute(normalizeOrigin(origin) + CALENDAR_EMBED_SCRIPT_PATH)}"`,
    `  data-calendar-widget="${id}"`,
    "  async",
    "></script>",
  ];
  switch (mode) {
    case "floating":
      return script.join("\n");
    case "inline":
      return [
        `<div data-systemcraft-calendar-inline="${id}"></div>`,
        ...script,
      ].join("\n");
    default: {
      const unhandled: never = mode;
      return unhandled;
    }
  }
}

/** The embed page in preview mode, which the console frames beside the settings. */
export function calendarWidgetPreviewUrl(
  origin: string,
  widgetId: string,
): string {
  return `${normalizeOrigin(origin)}${CALENDAR_WIDGET_PAGE_PATH}/${encodeURIComponent(widgetId)}?preview=1`;
}
