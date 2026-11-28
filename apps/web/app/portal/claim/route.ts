import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/orpc/server";
import { portalCookieAttributes } from "@/lib/sites/portal-session";

const THIRTY_DAYS = 30 * 24 * 60 * 60;

/** Exchanges an owner-issued invite link for an HttpOnly portal session. */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(new URL("/portal-expired", request.url));
  }

  let result;
  try {
    result = await serverClient.portal.claim({ token });
  } catch {
    return NextResponse.redirect(new URL("/portal-expired", request.url));
  }

  const response = NextResponse.redirect(new URL("/portal", request.url));
  response.headers.set(
    "set-cookie",
    portalCookieAttributes(THIRTY_DAYS).replace(
      "%VALUE%",
      encodeURIComponent(result.sessionToken),
    ),
  );
  return response;
}

export async function POST(request: NextRequest) {
  return GET(request);
}
