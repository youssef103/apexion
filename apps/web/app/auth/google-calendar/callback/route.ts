import { findMembershipByUserId } from "@systemcraft/db";
import { auth } from "@/platform/auth/server";
import { saveGoogleCalendarConnection } from "@/lib/google-calendar/connection";
import {
  exchangeGoogleCalendarCode,
  googleCalendarOAuthConfigured,
  openSealedGoogleCalendarTransaction,
} from "@/lib/google-calendar/oauth";
import { handleGoogleDriveCallback } from "@/lib/google-drive/callback";
import { routes } from "@/lib/routes";
import { NextRequest, NextResponse } from "next/server";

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

/**
 * Connect results land on the dashboard's appointments page, where the
 * connect section reads the `calendar` query param.
 */
function redirectToAppointments(status: "connected" | "error"): NextResponse {
  const url = appUrl(routes.appointments);
  url.searchParams.set("calendar", status);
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
  if (!googleCalendarOAuthConfigured()) return redirectToAppointments("error");

  const transactionCookie = request.cookies.get(COOKIE_NAME)?.value;
  const transaction = transactionCookie
    ? openSealedGoogleCalendarTransaction(transactionCookie)
    : null;
  const returnedState = request.nextUrl.searchParams.get("state");
  if (!transaction || !returnedState || returnedState !== transaction.state) {
    return redirectToAppointments("error");
  }

  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return redirectToAppointments("error");
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (
    !membership ||
    data.user.id !== transaction.ownerId ||
    membership.workspace.id !== transaction.workspaceId
  ) {
    return redirectToAppointments("error");
  }

  // The same registered Google callback serves Drive; the sealed state decides
  // which flow completes. Calendar cookies default to purpose "calendar".
  if (transaction.purpose === "drive") {
    const code = request.nextUrl.searchParams.get("code");
    return handleGoogleDriveCallback(request, transaction, code ?? "");
  }

  if (request.nextUrl.searchParams.has("error")) {
    return redirectToAppointments("error");
  }
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectToAppointments("error");

  try {
    const fresh = await exchangeGoogleCalendarCode({
      code,
      transaction,
    });
    await saveGoogleCalendarConnection(transaction.workspaceId, fresh);
    return redirectToAppointments("connected");
  } catch {
    return redirectToAppointments("error");
  }
}
