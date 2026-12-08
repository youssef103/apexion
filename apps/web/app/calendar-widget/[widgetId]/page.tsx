import {
  CalendarWidgetNotFoundError,
  FeatureDisabledError,
  type PublicCalendarWidgetConfig,
} from "@systemcraft/shared";
import { ORPCError, safe } from "@orpc/client";
import { notFound } from "next/navigation";
import { CalendarEmbedApp } from "@/features/calendar-widgets/embed";
import { isCalendarEmbedDisplay } from "@/lib/calendar-widget/embed-protocol";
import { serverClient } from "@/lib/orpc/server";

export default async function CalendarWidgetPage({
  params,
  searchParams,
}: {
  params: Promise<{ widgetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { widgetId } = await params;
  const { display, host } = await searchParams;

  const [error, data] = await safe(
    serverClient.calendarWidget.getConfig({ widgetId }),
  );
  let config: PublicCalendarWidgetConfig | null = data ?? null;
  if (error) {
    if (
      error instanceof CalendarWidgetNotFoundError ||
      (error instanceof ORPCError && error.code === "BAD_REQUEST")
    ) {
      notFound();
    }
    if (!(error instanceof FeatureDisabledError)) throw error;
    config = null;
  }

  return (
    <CalendarEmbedApp
      config={config}
      display={isCalendarEmbedDisplay(display) ? display : "auto"}
      host={typeof host === "string" ? host : null}
    />
  );
}
