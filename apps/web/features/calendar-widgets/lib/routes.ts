import type { Route } from "next";
import { routes } from "@/lib/routes";

export const CALENDAR_WIDGETS_ROUTE = routes.calendarWidgets;

export function calendarWidgetRoute(widgetId: string): Route {
  return `${CALENDAR_WIDGETS_ROUTE}/${encodeURIComponent(widgetId)}` as Route;
}
