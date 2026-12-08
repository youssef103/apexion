// Frame sizing and mount rules for the calendar loader. Pure and
// dependency-free so the loader can bundle it and node can test it.
import {
  CALENDAR_EMBED_MOBILE_MAX_WIDTH,
  type CalendarEmbedDisplay,
  type CalendarFrameMessage,
  type CalendarLauncherSize,
  type CalendarLayoutMessage,
  isCalendarFrameMessage,
  isCalendarWidgetId,
} from "./embed-protocol.ts";

export const CALENDAR_OPEN_WIDTH = 420;
export const CALENDAR_OPEN_HEIGHT = 680;
export const CALENDAR_LAUNCHER_MIN = 48;
export const CALENDAR_LAUNCHER_MAX_WIDTH = 360;
export const CALENDAR_LAUNCHER_MAX_HEIGHT = 120;
export const CALENDAR_INLINE_INITIAL_HEIGHT = 420;
export const CALENDAR_INLINE_MIN_HEIGHT = 120;
export const CALENDAR_INLINE_MAX_HEIGHT = 4000;

export type FrameStyles = Record<string, string>;
export type CalendarFrameKind = "floating" | "inline";

export function isMobileWidth(width: number): boolean {
  return width <= CALENDAR_EMBED_MOBILE_MAX_WIDTH;
}

export function calendarFrameUrl(input: {
  appOrigin: string;
  widgetId: string;
  display: CalendarEmbedDisplay;
  host: string;
}): string {
  const url = new URL(
    `/calendar-widget/${encodeURIComponent(input.widgetId)}`,
    input.appOrigin,
  );
  url.searchParams.set("display", input.display);
  url.searchParams.set("host", input.host);
  return url.toString();
}

/** Resets the customer's iframe CSS; every value is applied `!important`. */
export const BASE_FRAME_STYLES: FrameStyles = {
  border: "0",
  margin: "0",
  padding: "0",
  background: "transparent",
  // A color scheme that differs from the widget document's makes the iframe opaque.
  "color-scheme": "light",
  "max-width": "none",
  "max-height": "none",
  "min-width": "0",
  "min-height": "0",
};

export const HIDDEN_FLOATING_STYLES: FrameStyles = {
  position: "fixed",
  "z-index": "2147483000",
  top: "auto",
  bottom: "0",
  left: "auto",
  right: "0",
  width: "0",
  height: "0",
  visibility: "hidden",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampLauncherSize(
  size: CalendarLauncherSize | null,
): CalendarLauncherSize {
  if (!size) {
    return { width: CALENDAR_LAUNCHER_MIN, height: CALENDAR_LAUNCHER_MIN };
  }
  return {
    width: Math.ceil(
      clamp(size.width, CALENDAR_LAUNCHER_MIN, CALENDAR_LAUNCHER_MAX_WIDTH),
    ),
    height: Math.ceil(
      clamp(size.height, CALENDAR_LAUNCHER_MIN, CALENDAR_LAUNCHER_MAX_HEIGHT),
    ),
  };
}

export function clampInlineHeight(height: number): number {
  return Math.ceil(
    clamp(height, CALENDAR_INLINE_MIN_HEIGHT, CALENDAR_INLINE_MAX_HEIGHT),
  );
}

/** Where a floating frame sits and how big it is for a layout state. */
export function floatingFrameStyles(
  layout: CalendarLayoutMessage,
  mobile: boolean,
): FrameStyles {
  const side = layout.position === "bottom-left" ? "left" : "right";
  const otherSide = side === "left" ? "right" : "left";
  switch (layout.state) {
    case "hidden":
      return { ...HIDDEN_FLOATING_STYLES };
    case "collapsed": {
      const launcher = clampLauncherSize(layout.launcher);
      return {
        position: "fixed",
        "z-index": "2147483000",
        visibility: "visible",
        top: "auto",
        bottom: "0",
        [side]: "0",
        [otherSide]: "auto",
        width: `${launcher.width}px`,
        height: `${launcher.height}px`,
      };
    }
    case "open":
      if (mobile) {
        return {
          position: "fixed",
          "z-index": "2147483000",
          visibility: "visible",
          top: "0",
          bottom: "0",
          left: "0",
          right: "0",
          width: "100vw",
          height: "100dvh",
        };
      }
      return {
        position: "fixed",
        "z-index": "2147483000",
        visibility: "visible",
        top: "auto",
        bottom: "0",
        [side]: "0",
        [otherSide]: "auto",
        width: `min(${CALENDAR_OPEN_WIDTH}px, 100vw)`,
        height: `min(${CALENDAR_OPEN_HEIGHT}px, 100dvh)`,
      };
    default: {
      const unhandled: never = layout.state;
      throw new Error(`Unhandled layout: ${String(unhandled)}`);
    }
  }
}

/** The page behind a full-screen panel must not scroll. */
export function floatingLocksScroll(
  layout: CalendarLayoutMessage,
  mobile: boolean,
): boolean {
  return layout.state === "open" && mobile;
}

/** An inline frame flows with the page and takes its content's height. */
export function inlineFrameStyles(height: number): FrameStyles {
  return {
    position: "static",
    display: "block",
    visibility: "visible",
    width: "100%",
    height: `${clampInlineHeight(height)}px`,
    top: "auto",
    bottom: "auto",
    left: "auto",
    right: "auto",
    "z-index": "auto",
  };
}

/**
 * Which kind of frame a message commits to. A frame placed inline never goes
 * floating, and once committed a frame ignores the other kind's messages.
 * `null` means the message must be ignored.
 */
export function resolveFrameKind(
  display: CalendarEmbedDisplay,
  current: CalendarFrameKind | null,
  message: CalendarFrameMessage,
): CalendarFrameKind | null {
  const wanted: CalendarFrameKind =
    message.type === "systemcraft-calendar:size" ? "inline" : "floating";
  if (display === "inline" && wanted === "floating") return null;
  if (current !== null && current !== wanted) return null;
  return wanted;
}

/**
 * Whether a `message` event on the host page is for this frame: it must come
 * from the app's origin and from this frame's own window, carry a known
 * payload, and agree with the kind the frame has already committed to.
 */
export function acceptFrameMessage(input: {
  origin: string;
  appOrigin: string;
  fromFrame: boolean;
  data: unknown;
  display: CalendarEmbedDisplay;
  kind: CalendarFrameKind | null;
}): { kind: CalendarFrameKind; message: CalendarFrameMessage } | null {
  if (input.origin !== input.appOrigin || !input.fromFrame) return null;
  if (!isCalendarFrameMessage(input.data)) return null;
  const kind = resolveFrameKind(input.display, input.kind, input.data);
  return kind === null ? null : { kind, message: input.data };
}

export type ScriptMountPlan = {
  widgetId: string;
  display: CalendarEmbedDisplay;
} | null;

/**
 * What a script tag with `data-calendar-widget` mounts. A widget that already
 * has an inline placeholder on the page is not mounted a second time.
 */
export function scriptMountPlan(input: {
  widgetId: string | undefined;
  inline: boolean;
  inlineIdsOnPage: readonly string[];
}): ScriptMountPlan {
  const widgetId = input.widgetId?.trim();
  if (!isCalendarWidgetId(widgetId)) return null;
  if (input.inline) return { widgetId, display: "inline" };
  const normalized = widgetId.toLowerCase();
  if (
    input.inlineIdsOnPage.some((id) => id.trim().toLowerCase() === normalized)
  ) {
    return null;
  }
  return { widgetId, display: "auto" };
}
