import { NextResponse, type NextRequest } from "next/server";
import {
  completeSocialOAuth,
  oauthBindingCookieName,
} from "@/lib/marketing/connectors/social/oauth";
import { socialProvider } from "@/lib/marketing/connectors/social/providers";

export const runtime = "nodejs";

function origin(): string {
  const value = process.env["NEXT_PUBLIC_APP_URL"];
  if (!value) throw new Error("The app origin isn't configured.");
  return value;
}

function done(path: string, params: Record<string, string>): NextResponse {
  const url = new URL(path, origin());
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

/**
 * OAuth return. The signed, single-use state row is the credential: it binds
 * this callback to the workspace that started the flow (or to an invite), so
 * no session is required and a replayed or expired callback does nothing.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ platform: string }> },
) {
  const platform = (await params).platform;
  const accounts = "/dashboard/marketing/social-planner/accounts";
  if (!socialProvider(platform)?.oauth) return new Response(null, { status: 404 });
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  if (request.nextUrl.searchParams.has("error") || !state || !code) {
    return done(accounts, { error: "cancelled", platform });
  }
  try {
    const cookieName = oauthBindingCookieName(platform);
    const result = await completeSocialOAuth(platform, state, code, {
      binding: request.cookies.get(cookieName)?.value ?? null,
    });
    const response = !result.ok
      ? done(accounts, { error: result.reason, platform })
      : result.invited
        ? done("/auth/social/done", { platform })
        : done(accounts, { connected: platform });
    response.cookies.set(cookieName, "", { path: "/auth/social", maxAge: 0 });
    return response;
  } catch {
    return done(accounts, { error: "failed", platform });
  }
}
