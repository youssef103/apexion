import { findMembershipByUserId } from "@systemcraft/db";
import { auth } from "@/platform/auth/server";
import { saveMicrosoftConnection } from "@/lib/microsoft-calendar/connection";
import {
  exchangeMicrosoftCode,
  microsoftCalendarOAuthConfigured,
  openMicrosoftTransaction,
} from "@/lib/microsoft-calendar/oauth";
import { routes } from "@/lib/routes";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const COOKIE_NAME =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-microsoft-calendar-oauth"
    : "systemcraft-microsoft-calendar-oauth";

function appUrl(path: string): URL {
  const appOrigin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!appOrigin) throw new Error("The app origin isn't configured.");
  return new URL(path, appOrigin);
}

/** Results land on the Calendars page, which reads the `microsoft` query param. */
function redirectToCalendars(status: "connected" | "error"): NextResponse {
  const url = appUrl(`${routes.appointments}/calendars`);
  url.searchParams.set("microsoft", status);
  const response = NextResponse.redirect(url);
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  if (!microsoftCalendarOAuthConfigured()) return redirectToCalendars("error");

  const cookie = request.cookies.get(COOKIE_NAME)?.value;
  const transaction = cookie ? openMicrosoftTransaction(cookie) : null;
  const returnedState = request.nextUrl.searchParams.get("state");
  if (!transaction || !returnedState || returnedState !== transaction.state) {
    return redirectToCalendars("error");
  }

  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified)
    return redirectToCalendars("error");
  const membership = await findMembershipByUserId(data.user.id);
  if (
    !membership ||
    data.user.id !== transaction.ownerId ||
    membership.workspace.id !== transaction.workspaceId
  ) {
    return redirectToCalendars("error");
  }

  const code = request.nextUrl.searchParams.get("code");
  if (request.nextUrl.searchParams.has("error") || !code) {
    return redirectToCalendars("error");
  }
  try {
    const tokens = await exchangeMicrosoftCode(code, transaction);
    await saveMicrosoftConnection(transaction.workspaceId, tokens);
    return redirectToCalendars("connected");
  } catch {
    return redirectToCalendars("error");
  }
}
