"use client";

import type { PublicCalendarWidgetConfig } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { CalendarBookingFlow } from "./calendar-booking-flow";
import { CalendarUnavailableState } from "./calendar-embed-states";
import { postToHost, useElementSize } from "./use-embed-messaging";

/**
 * Inline mode: a flat card that is part of the host page. It reports its
 * height so the loader can size the iframe to the content.
 */
export function CalendarInlineShell({
  config,
}: {
  /** `null` when booking is switched off for the workspace. */
  config: PublicCalendarWidgetConfig | null;
}) {
  const t = useTranslations("calendarEmbed");
  const boxRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(boxRef);

  useEffect(() => {
    if (size === null) return;
    postToHost({ type: "systemcraft-calendar:size", height: size.height });
  }, [size]);

  const title = config?.title?.trim() || t("panel.title");

  return (
    <div ref={boxRef} className="w-full p-px">
      <section
        aria-label={title}
        className="flex flex-col overflow-hidden rounded-xl border bg-background text-foreground"
      >
        <header className="border-b px-4 py-3 sm:px-5">
          <h1 className="text-base font-semibold break-words">{title}</h1>
        </header>
        <div className="p-4 sm:p-5">
          {config ? (
            <CalendarBookingFlow config={config} />
          ) : (
            <CalendarUnavailableState />
          )}
        </div>
      </section>
    </div>
  );
}
