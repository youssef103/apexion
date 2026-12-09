"use client";

import type { PublicCalendarWidgetConfig } from "@systemcraft/shared";
import { ORPCError } from "@orpc/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { widgetThemeStyle } from "@/components/widget/widget-theme";
import type { CalendarEmbedDisplay } from "@/lib/calendar-widget/embed-protocol";
import { client, orpc } from "@/lib/orpc/client";
import { CalendarEmbedDocument } from "./calendar-embed-document";
import { CalendarFloatingShell } from "./calendar-floating-shell";
import { CalendarInlineShell } from "./calendar-inline-shell";
import { postToHost } from "./use-embed-messaging";

const CONFIG_REFRESH_MS = 2_000;

function HiddenWidget() {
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

type CalendarEmbedProps = {
  widgetId: string;
  initialConfig: PublicCalendarWidgetConfig | null;
  display: CalendarEmbedDisplay;
  host: string | null;
  embedded: boolean;
  liveLayout: boolean;
};

function CalendarEmbedContent({
  widgetId,
  initialConfig,
  display,
  host,
  embedded,
  liveLayout,
}: CalendarEmbedProps) {
  const { data: config } = useQuery({
    queryKey: orpc.calendarWidget.getConfig.queryKey({ input: { widgetId } }),
    queryFn: async ({ signal }) => {
      try {
        return await client.calendarWidget.getConfig(
          {
            widgetId,
            embedHost:
              embedded && window.parent !== window
                ? (host ?? undefined)
                : undefined,
          },
          { signal },
        );
      } catch (error) {
        if (
          error instanceof ORPCError &&
          (error.code === "FEATURE_DISABLED" || error.code === "NOT_FOUND")
        ) {
          return null;
        }
        throw error;
      }
    },
    initialData: initialConfig,
    refetchInterval: CONFIG_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
  // Cached loaders lock the iframe to the first layout message they receive.
  const mode = embedded && !liveLayout ? initialConfig?.mode : config?.mode;
  const kind =
    display === "inline" || mode === "inline" ? "inline" : "floating";
  const style = config ? widgetThemeStyle(config.color) : undefined;

  return (
    <CalendarEmbedDocument kind={kind} style={style}>
      {!config && embedded && liveLayout ? (
        <HiddenWidget />
      ) : kind === "inline" ? (
        <CalendarInlineShell config={config} />
      ) : config ? (
        <CalendarFloatingShell config={config} host={host} />
      ) : (
        <HiddenWidget />
      )}
    </CalendarEmbedDocument>
  );
}

export function CalendarEmbedApp(props: CalendarEmbedProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <CalendarEmbedContent {...props} />
    </QueryClientProvider>
  );
}
