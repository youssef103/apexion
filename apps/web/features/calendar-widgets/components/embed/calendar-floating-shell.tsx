"use client";

import type { PublicCalendarWidgetConfig } from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/components";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CalendarBookingFlow } from "./calendar-booking-flow";
import { CalendarLauncher } from "./calendar-launcher";
import {
  postToHost,
  useElementSize,
  useHostMobile,
} from "./use-embed-messaging";

/**
 * Floating mode: a launcher pinned to a bottom corner that opens the booking
 * panel above it, or full screen on phones. The loader sizes the iframe from
 * the layout messages posted here.
 */
export function CalendarFloatingShell({
  config,
  host,
}: {
  config: PublicCalendarWidgetConfig;
  host: string | null;
}) {
  const t = useTranslations("calendarEmbed");
  const [open, setOpen] = useState(false);
  const mobile = useHostMobile(host);
  const panelId = useId();
  const titleId = useId();
  const launcherBoxRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const launcherSize = useElementSize(launcherBoxRef);
  const state = open ? "open" : "collapsed";
  const side = config.position === "bottom-left" ? "mr-auto" : "ml-auto";

  useEffect(() => {
    if (launcherSize === null) return;
    postToHost({
      type: "systemcraft-calendar:layout",
      state,
      position: config.position,
      launcher: launcherSize,
    });
  }, [state, config.position, launcherSize]);

  useEffect(() => {
    if (open) closeRef.current?.focus();
    else if (wasOpenRef.current) launcherRef.current?.focus();
    wasOpenRef.current = open;
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
    }
  }

  const title = config.title?.trim() || t("panel.title");

  return (
    <div
      onKeyDown={onKeyDown}
      className="flex h-dvh w-full flex-col justify-end"
    >
      {open ? (
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            mobile ? "p-0" : "px-4 pt-4",
          )}
        >
          <section
            id={panelId}
            role="dialog"
            aria-labelledby={titleId}
            className={cn(
              "flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground",
              mobile
                ? "rounded-none"
                : "animate-in rounded-2xl border shadow-sheet duration-200 fade-in slide-in-from-bottom-2",
            )}
          >
            <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
              <h1
                id={titleId}
                className="min-w-0 flex-1 truncate text-base font-semibold"
              >
                {title}
              </h1>
              <Button
                ref={closeRef}
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label={t("panel.close")}
              >
                <XIcon aria-hidden />
              </Button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
              <CalendarBookingFlow config={config} />
            </div>
          </section>
        </div>
      ) : null}
      <div
        ref={launcherBoxRef}
        className={cn("w-max shrink-0 p-4", side, open && mobile && "hidden")}
      >
        <CalendarLauncher
          ref={launcherRef}
          open={open}
          label={config.buttonLabel}
          controls={panelId}
          onToggle={() => setOpen((current) => !current)}
        />
      </div>
    </div>
  );
}
