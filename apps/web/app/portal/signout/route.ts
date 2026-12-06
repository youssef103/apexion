import { NextResponse, type NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/sites/portal-session";

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(
    new URL("/portal-expired?reason=signedOut", request.url),
  );
  response.cookies.set(PORTAL_COOKIE, "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
  });
  response.headers.set("cache-control", "no-store");
  return response;
}
