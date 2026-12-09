import arCalendarMessages from "../i18n/messages/ar/calendarEmbed.json";
import enCalendarMessages from "../i18n/messages/en/calendarEmbed.json";
import {
  type CalendarEmbedDisplay,
  type CalendarLayoutMessage,
  type CalendarViewportMessage,
  isCalendarWidgetId,
} from "../lib/calendar-widget/embed-protocol";
import {
  BASE_FRAME_STYLES,
  CALENDAR_INLINE_INITIAL_HEIGHT,
  type CalendarFrameKind,
  type FrameStyles,
  acceptFrameMessage,
  HIDDEN_FLOATING_STYLES,
  calendarFrameUrl,
  floatingFrameStyles,
  floatingLocksScroll,
  inlineFrameStyles,
  isMobileWidth,
  scriptMountPlan,
} from "../lib/calendar-widget/layout";

// `currentScript` is only set while the script first runs.
const script = document.currentScript;

const FRAME_ATTRIBUTE = "data-systemcraft-calendar";
const INLINE_ATTRIBUTE = "data-systemcraft-calendar-inline";
const MOUNTED_ATTRIBUTE = "data-systemcraft-calendar-mounted";

// The embed script runs on the host page, outside NextIntlClientProvider.
const iframeTitles = {
  en: enCalendarMessages.calendarEmbed.iframeTitle,
  ar: arCalendarMessages.calendarEmbed.iframeTitle,
};

function setStyles(element: HTMLElement, styles: FrameStyles) {
  for (const [name, value] of Object.entries(styles)) {
    // `important` so the customer's own CSS for iframes can't resize the widget.
    element.style.setProperty(name, value, "important");
  }
}

function isMobile(): boolean {
  return isMobileWidth(window.innerWidth);
}

// Shared by every calendar frame on the page, so two open panels can't
// restore each other's overflow.
const scrollLockers = new Set<HTMLIFrameElement>();
let savedOverflow: { html: string; body: string } | null = null;

function setScrollLock(frame: HTMLIFrameElement, locked: boolean) {
  if (locked) scrollLockers.add(frame);
  else scrollLockers.delete(frame);
  if (scrollLockers.size > 0 && !savedOverflow) {
    savedOverflow = {
      html: document.documentElement.style.overflow,
      body: document.body.style.overflow,
    };
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
  } else if (scrollLockers.size === 0 && savedOverflow) {
    document.documentElement.style.overflow = savedOverflow.html;
    document.body.style.overflow = savedOverflow.body;
    savedOverflow = null;
  }
}

type Placement =
  { kind: "inside"; container: Element } | { kind: "after"; anchor: Element };

function insertFrame(frame: HTMLIFrameElement, placement: Placement) {
  if (placement.kind === "inside") {
    placement.container.appendChild(frame);
    return;
  }
  const parent = placement.anchor.parentElement;
  // A frame inside <head> never renders.
  if (!parent || parent === document.head) {
    document.body.appendChild(frame);
    return;
  }
  placement.anchor.after(frame);
}

function mount(
  appOrigin: string,
  widgetId: string,
  display: CalendarEmbedDisplay,
  placement: Placement,
) {
  const frame = document.createElement("iframe");
  frame.setAttribute(FRAME_ATTRIBUTE, widgetId);
  const hostLocale = document.documentElement.lang.slice(0, 2).toLowerCase();
  frame.title =
    iframeTitles[hostLocale as keyof typeof iframeTitles] ?? iframeTitles.en;
  frame.referrerPolicy = "no-referrer-when-downgrade";
  frame.src = calendarFrameUrl({
    appOrigin,
    widgetId,
    display,
    host: location.hostname,
  });
  setStyles(frame, BASE_FRAME_STYLES);
  setStyles(
    frame,
    display === "inline"
      ? inlineFrameStyles(CALENDAR_INLINE_INITIAL_HEIGHT)
      : HIDDEN_FLOATING_STYLES,
  );

  let kind: CalendarFrameKind | null = display === "inline" ? "inline" : null;
  let layout: CalendarLayoutMessage | null = null;
  let lastMobile: boolean | null = null;

  function postViewport() {
    const mobile = isMobile();
    if (mobile === lastMobile) return;
    lastMobile = mobile;
    const message: CalendarViewportMessage = {
      type: "systemcraft-calendar:viewport",
      mobile,
    };
    frame.contentWindow?.postMessage(message, appOrigin);
  }

  function applyLayout() {
    if (!layout) return;
    const mobile = isMobile();
    setScrollLock(frame, floatingLocksScroll(layout, mobile));
    setStyles(frame, floatingFrameStyles(layout, mobile));
  }

  window.addEventListener("message", (event) => {
    const accepted = acceptFrameMessage({
      origin: event.origin,
      appOrigin,
      fromFrame: event.source === frame.contentWindow,
      data: event.data,
      display,
    });
    if (accepted === null) return;
    const { message } = accepted;
    if (kind !== accepted.kind || layout?.state === "hidden") lastMobile = null;
    kind = accepted.kind;
    if (message.type === "systemcraft-calendar:size") {
      layout = null;
      setScrollLock(frame, false);
      setStyles(frame, inlineFrameStyles(message.height));
      return;
    }
    layout = message;
    if (layout.state !== "hidden") postViewport();
    applyLayout();
  });

  window.addEventListener("resize", () => {
    if (!layout || layout.state === "hidden") return;
    postViewport();
    applyLayout();
  });

  insertFrame(frame, placement);
}

function mountInlinePlaceholders(appOrigin: string) {
  for (const element of document.querySelectorAll(`[${INLINE_ATTRIBUTE}]`)) {
    if (element.hasAttribute(MOUNTED_ATTRIBUTE)) continue;
    const widgetId = element.getAttribute(INLINE_ATTRIBUTE)?.trim();
    if (!isCalendarWidgetId(widgetId)) {
      console.warn(
        `systemcraft: ${INLINE_ATTRIBUTE} needs the calendar widget id.`,
      );
      continue;
    }
    element.setAttribute(MOUNTED_ATTRIBUTE, "");
    mount(appOrigin, widgetId, "inline", {
      kind: "inside",
      container: element,
    });
  }
}

function inlineIdsOnPage(): string[] {
  return [...document.querySelectorAll(`[${INLINE_ATTRIBUTE}]`)].map(
    (element) => element.getAttribute(INLINE_ATTRIBUTE) ?? "",
  );
}

function mountScript(appOrigin: string, tag: HTMLScriptElement) {
  if (tag.hasAttribute(MOUNTED_ATTRIBUTE)) return;
  if (tag.dataset.calendarWidget === undefined) return;
  const plan = scriptMountPlan({
    widgetId: tag.dataset.calendarWidget,
    inline: tag.hasAttribute("data-inline"),
    inlineIdsOnPage: inlineIdsOnPage(),
  });
  tag.setAttribute(MOUNTED_ATTRIBUTE, "");
  if (!plan) {
    if (!isCalendarWidgetId(tag.dataset.calendarWidget.trim())) {
      console.warn("systemcraft: data-calendar-widget needs the widget id.");
    }
    return;
  }
  mount(appOrigin, plan.widgetId, plan.display, { kind: "after", anchor: tag });
}

function init() {
  if (!(script instanceof HTMLScriptElement) || !script.src) return;
  const appOrigin = new URL(script.src).origin;
  const tag = script;

  const run = () => {
    mountInlinePlaceholders(appOrigin);
    mountScript(appOrigin, tag);
  };

  // Placeholders below an async script may not be parsed yet, and a script
  // tag must not mount a widget that also has a placeholder further down.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
}

init();
