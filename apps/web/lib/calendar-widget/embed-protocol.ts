// Messages between the calendar embed script (on the customer's page) and the
// calendar widget iframe. The calendar loader bundles this file, so it must
// stay dependency-free. It is separate from the chat protocol so both embeds,
// and several calendar widgets, can share one page.

export const CALENDAR_EMBED_POSITIONS = [
  "bottom-left",
  "bottom-right",
] as const;
export type CalendarEmbedPosition = (typeof CALENDAR_EMBED_POSITIONS)[number];

export const CALENDAR_EMBED_LAYOUT_STATES = [
  "hidden",
  "collapsed",
  "open",
] as const;
export type CalendarEmbedLayoutState =
  (typeof CALENDAR_EMBED_LAYOUT_STATES)[number];

/**
 * How the loader asked the iframe to render. `inline` is forced by an inline
 * placeholder or `data-inline`; `auto` follows the widget's saved mode.
 */
export const CALENDAR_EMBED_DISPLAYS = ["auto", "inline"] as const;
export type CalendarEmbedDisplay = (typeof CALENDAR_EMBED_DISPLAYS)[number];

/** Viewports this wide or narrower get the full-screen floating panel. */
export const CALENDAR_EMBED_MOBILE_MAX_WIDTH = 640;

/** Upper bound for any size the iframe reports, in CSS pixels. */
export const CALENDAR_EMBED_MAX_REPORTED_SIZE = 10_000;

export type CalendarLauncherSize = { width: number; height: number };

/** Iframe → page, floating mode. The first one also means the widget is ready. */
export type CalendarLayoutMessage = {
  type: "systemcraft-calendar:layout";
  state: CalendarEmbedLayoutState;
  position: CalendarEmbedPosition;
  /** The collapsed launcher's measured box, including its shadow margin. */
  launcher: CalendarLauncherSize | null;
};

/** Iframe → page, inline mode: the content height to resize the frame to. */
export type CalendarSizeMessage = {
  type: "systemcraft-calendar:size";
  height: number;
};

export type CalendarFrameMessage = CalendarLayoutMessage | CalendarSizeMessage;

/** Page → iframe, whenever the page's viewport crosses the phone width. */
export type CalendarViewportMessage = {
  type: "systemcraft-calendar:viewport";
  mobile: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: unknown,
): value is T {
  return options.some((option) => option === value);
}

function isReportedSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= CALENDAR_EMBED_MAX_REPORTED_SIZE
  );
}

function isLauncherSize(value: unknown): value is CalendarLauncherSize {
  return (
    isRecord(value) &&
    isReportedSize(value.width) &&
    isReportedSize(value.height)
  );
}

export function isCalendarLayoutMessage(
  data: unknown,
): data is CalendarLayoutMessage {
  return (
    isRecord(data) &&
    data.type === "systemcraft-calendar:layout" &&
    isOneOf(CALENDAR_EMBED_LAYOUT_STATES, data.state) &&
    isOneOf(CALENDAR_EMBED_POSITIONS, data.position) &&
    (data.launcher === null || isLauncherSize(data.launcher))
  );
}

export function isCalendarSizeMessage(
  data: unknown,
): data is CalendarSizeMessage {
  return (
    isRecord(data) &&
    data.type === "systemcraft-calendar:size" &&
    isReportedSize(data.height)
  );
}

export function isCalendarFrameMessage(
  data: unknown,
): data is CalendarFrameMessage {
  return isCalendarLayoutMessage(data) || isCalendarSizeMessage(data);
}

export function isCalendarViewportMessage(
  data: unknown,
): data is CalendarViewportMessage {
  return (
    isRecord(data) &&
    data.type === "systemcraft-calendar:viewport" &&
    typeof data.mobile === "boolean"
  );
}

export function isCalendarEmbedDisplay(
  value: unknown,
): value is CalendarEmbedDisplay {
  return isOneOf(CALENDAR_EMBED_DISPLAYS, value);
}

const WIDGET_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Calendar widget ids are UUIDs; anything else is a typo in the snippet. */
export function isCalendarWidgetId(value: unknown): value is string {
  return typeof value === "string" && WIDGET_ID_PATTERN.test(value);
}
