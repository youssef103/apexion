import "server-only";
import { saveMediaDriveConnection } from "@systemcraft/db";
import type { GoogleCalendarOAuthTransaction } from "@/lib/google-calendar/oauth";
import { routes } from "@/lib/routes";
import { NextResponse, type NextRequest } from "next/server";
import { Temporal } from "temporal-polyfill";
import { DRIVE_SCOPE, exchangeDriveCode, encryptDriveTokens } from "./oauth";

export const GOOGLE_DRIVE_COOKIE =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-google-calendar-oauth"
    : "systemcraft-google-calendar-oauth";

function driveAppUrl(status: "connected" | "error" | null): URL {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  const url = new URL(routes.mediaStorage, origin);
  if (status) url.searchParams.set("drive", status);
  return url;
}

function clearDriveCookie(response: NextResponse): void {
  response.cookies.set(GOOGLE_DRIVE_COOKIE, "", {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function handleGoogleDriveCallback(
  request: NextRequest,
  transaction: GoogleCalendarOAuthTransaction,
  code: string,
): Promise<NextResponse> {
  if (request.nextUrl.searchParams.has("error")) {
    const response = NextResponse.redirect(driveAppUrl("error"));
    clearDriveCookie(response);
    return response;
  }
  try {
    const fresh = await exchangeDriveCode(code, transaction);
    const encrypted = encryptDriveTokens(fresh);
    await saveMediaDriveConnection({
      workspaceId: transaction.workspaceId,
      ...encrypted,
      scopes: fresh.scopes.includes(DRIVE_SCOPE) ? [DRIVE_SCOPE] : fresh.scopes,
      accountEmail: null,
      tokenExpiresAt: Temporal.Instant.fromEpochMilliseconds(fresh.expiresAt),
    });
    const response = NextResponse.redirect(driveAppUrl("connected"));
    clearDriveCookie(response);
    return response;
  } catch {
    const response = NextResponse.redirect(driveAppUrl("error"));
    clearDriveCookie(response);
    return response;
  }
}
