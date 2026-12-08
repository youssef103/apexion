import { NextResponse } from "next/server";
import { calendarWidgetContentSecurityPolicy } from "./frame-csp.ts";

export { calendarWidgetContentSecurityPolicy };

/** Matches the calendar widget iframe route and captures the widget id. */
export const CALENDAR_WIDGET_PATH = /^\/calendar-widget\/([^/]+)/;

/**
 * The proxy branch for `/calendar-widget/<id>`, mirroring the chat widget's:
 * Next.js reads the nonce from the request CSP and stamps framework scripts.
 */
export async function calendarWidgetProxy(
  widgetId: string,
  requestHeaders: Headers,
  nonce: string,
  development: boolean,
): Promise<NextResponse> {
  const csp = await calendarWidgetContentSecurityPolicy({
    widgetId,
    nonce,
    development,
  });
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}
