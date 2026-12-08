"use client";

import { type RefObject, useEffect, useState } from "react";
import {
  type CalendarFrameMessage,
  type CalendarLauncherSize,
  isCalendarViewportMessage,
} from "@/lib/calendar-widget/embed-protocol";

export function postToHost(message: CalendarFrameMessage) {
  if (window.parent === window) return;
  // The page's origin isn't known here, and sizes and layout aren't sensitive.
  window.parent.postMessage(message, "*");
}

/** The host page's phone-width flag, sent by the loader from the page's own viewport. */
export function useHostMobile(host: string | null): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== window.parent) return;
      if (!host) return;
      try {
        if (new URL(event.origin).hostname !== host) return;
      } catch {
        return;
      }
      if (isCalendarViewportMessage(event.data)) setMobile(event.data.mobile);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [host]);
  return mobile;
}

/** The element's border-box size, rounded up; `null` until first measured. */
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
): CalendarLauncherSize | null {
  const [size, setSize] = useState<CalendarLauncherSize | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect();
      const next = {
        width: Math.ceil(rect.width),
        height: Math.ceil(rect.height),
      };
      setSize((current) =>
        current &&
        current.width === next.width &&
        current.height === next.height
          ? current
          : next,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
