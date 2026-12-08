import { getPublicCalendarWidget, listSiteDomains } from "@systemcraft/db";
import { widgetContentSecurityPolicy } from "../../platform/security/content-security-policy.ts";
import { DEVELOPMENT_HOSTS } from "../visitor/development-hosts.ts";
import { calendarFrameAncestorHosts, originHostOrNull } from "./frame-hosts.ts";

/** The iframe page's CSP: frame-ancestors from the widget, its workspace's Sites and the app. */
export async function calendarWidgetContentSecurityPolicy(input: {
  widgetId: string;
  nonce: string;
  development: boolean;
}): Promise<string> {
  const widget = await getPublicCalendarWidget(input.widgetId);
  const siteDomains = widget ? await listSiteDomains(widget.workspaceId) : [];
  const hosts = calendarFrameAncestorHosts({
    allowedDomains: widget?.allowedDomains ?? null,
    siteHosts: siteDomains
      .filter((domain) => domain.verifiedAt !== null)
      .map((domain) => domain.host),
    appHost: originHostOrNull(process.env.NEXT_PUBLIC_APP_URL),
    developmentHosts: DEVELOPMENT_HOSTS,
  });
  return widgetContentSecurityPolicy({
    allowedDomains: hosts,
    development: input.development,
    nonce: input.nonce,
  });
}
