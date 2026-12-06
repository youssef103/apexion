import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/orpc/server";
import { portalCookieAttributes } from "@/lib/sites/portal-session";
import { isPortalSessionError } from "@/lib/sites/portal-ui";

const THIRTY_DAYS = 30 * 24 * 60 * 60;

/**
 * After an outage the invite token is parked in a short-lived HttpOnly cookie
 * scoped to this route, so "Try again" can re-attempt the claim without the
 * token ever appearing in a URL, a referrer or a log line.
 */
const RETRY_COOKIE = "sc_portal_claim_retry";
const RETRY_TTL_SECONDS = 10 * 60;

function retryCookie(value: string, maxAgeSeconds: number): string {
  return [
    `${RETRY_COOKIE}=${value}`,
    "Path=/portal/claim",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}

function readRetryToken(request: NextRequest): string | null {
  const raw = request.cookies.get(RETRY_COOKIE)?.value;
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Redirects must not leak the invite token (in this URL) or be cached. */
function redirectTo(request: NextRequest, path: string) {
  const response = NextResponse.redirect(new URL(path, request.url));
  response.headers.set("referrer-policy", "no-referrer");
  response.headers.set("cache-control", "no-store");
  return response;
}

/** Exchanges an owner-issued invite link for an HttpOnly portal session. */
export async function GET(request: NextRequest) {
  const isRetry = request.nextUrl.searchParams.get("retry") === "1";
  const token =
    request.nextUrl.searchParams.get("token") ??
    (isRetry ? readRetryToken(request) : null);
  if (!token) return redirectTo(request, "/portal-expired");

  let result;
  try {
    result = await serverClient.portal.claim({ token });
  } catch (error) {
    // A revoked or unknown link is "expired"; an outage is not the link's fault,
    // so keep the token for one more attempt.
    if (isPortalSessionError(error) || isInvalidInput(error)) {
      const response = redirectTo(request, "/portal-expired");
      response.headers.append("set-cookie", retryCookie("", 0));
      return response;
    }
    const response = redirectTo(request, "/portal-expired?reason=claimFailed");
    response.headers.append(
      "set-cookie",
      retryCookie(encodeURIComponent(token), RETRY_TTL_SECONDS),
    );
    return response;
  }

  const response = redirectTo(request, "/portal");
  response.headers.set(
    "set-cookie",
    portalCookieAttributes(THIRTY_DAYS).replace(
      "%VALUE%",
      encodeURIComponent(result.sessionToken),
    ),
  );
  response.headers.append("set-cookie", retryCookie("", 0));
  return response;
}

/** A malformed token fails input validation before it reaches the handler. */
function isInvalidInput(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "BAD_REQUEST"
  );
}

export async function POST(request: NextRequest) {
  return GET(request);
}
