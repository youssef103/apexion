"use client";

import type { PublicCalendarWidgetConfig } from "@systemcraft/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { widgetThemeStyle } from "@/components/widget/widget-theme";
import type { CalendarEmbedDisplay } from "@/lib/calendar-widget/embed-protocol";
import { CalendarEmbedDocument } from "./calendar-embed-document";
import { CalendarFloatingShell } from "./calendar-floating-shell";
import { CalendarInlineShell } from "./calendar-inline-shell";
import { postToHost } from "./use-embed-messaging";

/** A floating widget with booking switched off stays out of the host page. */
function HiddenFloating() {
  useEffect(() => {
    postToHost({
      type: "systemcraft-calendar:layout",
      state: "hidden",
      position: "bottom-right",
      launcher: null,
    });
  }, []);
  return null;
}

/** The calendar widget iframe app: floating launcher and panel, or the inline card. */
export function CalendarEmbedApp({
  config,
  display,
  host,
}: {
  /** `null` when booking is switched off for the workspace. */
  config: PublicCalendarWidgetConfig | null;
  display: CalendarEmbedDisplay;
  host: string | null;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  const kind =
    display === "inline" || config?.mode === "inline" ? "inline" : "floating";
  const style = config ? widgetThemeStyle(config.color) : undefined;

  return (
    <QueryClientProvider client={queryClient}>
      <CalendarEmbedDocument kind={kind} style={style}>
        {kind === "inline" ? (
          <CalendarInlineShell config={config} />
        ) : config ? (
          <CalendarFloatingShell config={config} host={host} />
        ) : (
          <HiddenFloating />
        )}
      </CalendarEmbedDocument>
    </QueryClientProvider>
  );
}
