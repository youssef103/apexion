import { findMembershipByUserId, getWorkspaceFeatures } from "@systemcraft/db";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { auth } from "@/platform/auth/server";
import {
  createGoogleCalendarTransaction,
  googleCalendarAuthorizationUrl,
  googleCalendarOAuthConfigured,
  sealGoogleCalendarTransaction,
} from "@/lib/google-calendar/oauth";
import { routes } from "@/lib/routes";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const COOKIE_NAME =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-google-calendar-oauth"
    : "systemcraft-google-calendar-oauth";

function appUrl(path: string): URL {
  const appOrigin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!appOrigin) throw new Error("The app origin isn't configured.");
  return new URL(path, appOrigin);
}

export async function GET() {
  if (!googleCalendarOAuthConfigured()) {
    return Response.json(
      { error: "Google Calendar sign-in isn't configured on this deployment." },
      { status: 503 },
    );
  }

  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return NextResponse.redirect(appUrl(routes.signIn));
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (!membership) return NextResponse.redirect(appUrl(routes.signIn));
  const features = await getWorkspaceFeatures(membership.workspace.id);
  if (!isLocationFeatureEnabled(features, "calendarGoogle")) {
    return Response.json(
      { error: "This calendar provider is turned off for this location." },
      { status: 403 },
    );
  }

  const transaction = createGoogleCalendarTransaction({
    ownerId: data.user.id,
    workspaceId: membership.workspace.id,
  });
  const response = NextResponse.redirect(
    googleCalendarAuthorizationUrl(transaction),
  );
  response.cookies.set(
    COOKIE_NAME,
    sealGoogleCalendarTransaction(transaction),
    {
      httpOnly: true,
      secure: process.env["NODE_ENV"] === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
