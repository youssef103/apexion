import {
  getPublicWidgetAllowedDomains,
  getSiteDomainByHost,
  getSiteObject,
  getWorkspaceFeaturesIfExists,
} from "@systemcraft/db";
import { siteDocumentSchema, siteFlagForKind } from "@systemcraft/shared";
import { normalizeSiteDomain } from "@/lib/sites/domain-verification";
import { snapshotCsp } from "@/lib/sites/csp";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { agencySettingsSectionRoute, routes } from "@/lib/routes";
import { agencySettingsSlugs } from "@/lib/settings/sections";
import { DEVELOPMENT_HOSTS } from "@/lib/visitor/development-hosts";
import { defaultLocale, isLocale, type Locale } from "@/i18n/locales";
import { LOCALE_HEADER } from "@/i18n/request";

const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier";
const LOCALE_COOKIE = "systemcraft:locale";
const WIDGET_PATH = /^\/widget\/([^/]+)/;
const LOCALE_PREFIX = /^\/(en|ar)(?:\/|$)/;
const NON_LOCALIZED_PATH =
  /^\/(?:_next|api|rpc|mcp|webhooks|attachments|s|widget|media\/shared|embed\.js|favicon|auth\/(?:google-calendar|google-drive|openai)|portal\/(?:claim|signout)|[^/]*\.)/;

const neonAuthProxy = auth.middleware({ loginUrl: routes.signIn });

function localize(path: string, locale: Locale): string {
  return `/${locale}${path === "/" ? "" : path}`;
}

function detectLocale(request: NextRequest): Locale {
  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (cookie && isLocale(cookie)) return cookie;

  const header = request.headers.get("accept-language") ?? "";
  for (const part of header.split(",")) {
    const language = part.split(";")[0]?.trim().slice(0, 2).toLowerCase();
    if (language && isLocale(language)) return language;
  }
  return defaultLocale;
}

function frameAncestors(allowedDomains: readonly string[] | null): string {
  const hosts = allowedDomains
    ? [...new Set([...allowedDomains, ...DEVELOPMENT_HOSTS])]
    : [];
  if (hosts.length === 0) {
    return "frame-ancestors 'none'";
  }
  const sources = hosts.flatMap((domain) => [
    `http://${domain}`,
    `https://${domain}`,
    `http://${domain}:*`,
    `https://${domain}:*`,
  ]);
  return `frame-ancestors ${sources.join(" ")}`;
}

// The widget iframe is public: no auth, only a per-widget frame-ancestors
// policy so it renders only inside that widget's allowed domains.
async function widgetProxy(widgetId: string): Promise<NextResponse> {
  const widget = await getPublicWidgetAllowedDomains(widgetId);
  const response = NextResponse.next();
  response.headers.set(
    "Content-Security-Policy",
    frameAncestors(widget?.domains ?? null),
  );
  return response;
}

/** Public, token- or portal-cookie-authenticated pages that must skip owner auth. */
const PUBLIC_PAGE =
  /^\/(?:booking|portal|portal-expired|auth\/verify-email)(?:\/|$)/;

const APP_PREFIX =
  /^\/(?:_next|api|rpc|mcp|portal|portal-expired|attachments|widget|s|media|dashboard|agency|superadmin|auth|favicon|csp-report|embed\.js)(?:\/|$)/;

/** Rewrites a verified custom host to that object's published snapshot. */
async function customDomainProxy(
  request: NextRequest,
  pathname: string,
): Promise<NextResponse | null> {
  if (APP_PREFIX.test(pathname)) return null;
  const host = normalizeSiteDomain(request.headers.get("host") ?? "");
  if (!host) return null;
  const domain = await getSiteDomainByHost(host);
  if (!domain?.verifiedAt) return null;
  const object = await getSiteObject(domain.workspaceId, domain.objectId);
  if (!object || object.status !== "published") return null;
  const features = await getWorkspaceFeaturesIfExists(domain.workspaceId);
  if (!features?.[siteFlagForKind(object.kind)]) return null;

  const parsed = siteDocumentSchema.safeParse(object.document);
  let page = "";
  if (parsed.success) {
    const doc = parsed.data;
    if (doc.kind === "funnels") page = `/${doc.steps[0]?.slug ?? ""}`;
    if (doc.kind === "websites") page = `/${doc.pages[0]?.slug ?? ""}`;
  }
  const target = new URL(
    `/s/${domain.workspaceId}/${object.kind}/${object.slug}${page}`,
    request.url,
  );
  const nonce = randomBytes(16).toString("base64");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-snapshot-nonce", nonce);
  const response = NextResponse.rewrite(target, {
    request: { headers: requestHeaders },
  });
  response.headers.set("content-security-policy", snapshotCsp(nonce));
  return response;
}

export default async function proxy(request: NextRequest) {
  const rawPathname = request.nextUrl.pathname;
  const prefix = rawPathname.match(LOCALE_PREFIX);
  const locale = prefix?.[1] as Locale | undefined;
  const pathname = locale
    ? rawPathname.slice(locale.length + 1) || "/"
    : rawPathname;
  const activeLocale = locale ?? detectLocale(request);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LOCALE_HEADER, activeLocale);

  const withLocale = (response: NextResponse): NextResponse => {
    if (response.headers.get("x-middleware-next") === null) {
      response.headers.set(
        `x-middleware-request-${LOCALE_HEADER}`,
        activeLocale,
      );
      return response;
    }
    const localized = NextResponse.next({
      request: { headers: requestHeaders },
    });
    response.headers.forEach((value, key) => {
      if (!key.startsWith("x-middleware")) localized.headers.set(key, value);
    });
    return localized;
  };

  const custom = await customDomainProxy(request, pathname);
  if (custom) return withLocale(custom);

  const movedSettings = pathname.match(/^\/dashboard\/settings\/([^/]+)\/?$/);
  if (movedSettings?.[1] && agencySettingsSlugs.includes(movedSettings[1])) {
    const target = new URL(
      localize(agencySettingsSectionRoute(movedSettings[1]), activeLocale),
      request.url,
    );
    target.search = request.nextUrl.search;
    return withLocale(NextResponse.redirect(target));
  }
  if (pathname === routes.features || pathname === `${routes.features}/`) {
    const target = new URL(
      localize(agencySettingsSectionRoute("features"), activeLocale),
      request.url,
    );
    target.search = request.nextUrl.search;
    return withLocale(NextResponse.redirect(target));
  }

  const hasVerifier = request.nextUrl.searchParams.has(SESSION_VERIFIER_PARAM);
  const ignoresVerifier =
    NON_LOCALIZED_PATH.test(pathname) ||
    PUBLIC_PAGE.test(pathname) ||
    pathname === "/mcp";
  if (
    !locale &&
    !ignoresVerifier &&
    !NON_LOCALIZED_PATH.test(pathname) &&
    !(pathname === "/" && hasVerifier)
  ) {
    const target = new URL(
      localize(rawPathname, detectLocale(request)),
      request.url,
    );
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target);
  }

  const widget = pathname.match(WIDGET_PATH);
  if (widget?.[1]) {
    return withLocale(await widgetProxy(widget[1]));
  }

  const publicPrefix = NON_LOCALIZED_PATH.test(pathname);
  if (
    (publicPrefix ||
      PUBLIC_PAGE.test(pathname) ||
      pathname === "/mcp" ||
      pathname === "/") &&
    (!hasVerifier || ignoresVerifier)
  ) {
    return withLocale(NextResponse.next());
  }

  // Neon Auth only recognises unprefixed public routes, so hand it the path
  // with the locale segment removed. The response is still served under the
  // prefixed URL.
  const authUrl = new URL(request.url);
  authUrl.pathname = pathname;
  const authRequest = new NextRequest(authUrl, {
    method: request.method,
    headers: request.headers,
  });
  const response = await neonAuthProxy(authRequest);
  const location = response.headers.get("location");
  const locationPath = location
    ? new URL(location, request.url).pathname
    : null;
  const exchangedOnHome =
    pathname === routes.home && hasVerifier && locationPath === routes.home;
  if (exchangedOnHome) {
    response.headers.set(
      "location",
      new URL(localize(routes.dashboard, activeLocale), request.url).toString(),
    );
  } else if (
    location &&
    locationPath &&
    !NON_LOCALIZED_PATH.test(locationPath)
  ) {
    const target = new URL(location, request.url);
    target.pathname = localize(locationPath, activeLocale);
    response.headers.set("location", target.toString());
  }
  return withLocale(response);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/agency/:path*",
    "/superadmin/:path*",
    "/auth/welcome",
    "/widget/:path*",
    {
      source: "/",
      has: [{ type: "query", key: "neon_auth_session_verifier" }],
    },
    "/:path*",
  ],
};
