import { findMembershipByUserId } from "@systemcraft/db";
import { auth } from "@/platform/auth/server";
import {
  createGoogleOAuthTransaction,
  googleCalendarOAuthConfigured,
  sealGoogleCalendarTransaction,
} from "@/lib/google-calendar/oauth";
import {
  driveAuthorizationUrl,
  driveOAuthConfigured,
} from "@/lib/google-drive/oauth";
import { GOOGLE_DRIVE_COOKIE } from "@/lib/google-drive/callback";
import { routes } from "@/lib/routes";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function appUrl(path: string): URL {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  return new URL(path, origin);
}

export async function GET() {
  if (!googleCalendarOAuthConfigured() || !driveOAuthConfigured()) {
    return Response.json(
      { error: "Google Drive sign-in isn't configured on this deployment." },
      { status: 503 },
    );
  }
  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return NextResponse.redirect(appUrl(routes.signIn));
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (!membership) return NextResponse.redirect(appUrl(routes.signIn));

  const transaction = createGoogleOAuthTransaction(
    { ownerId: data.user.id, workspaceId: membership.workspace.id },
    "drive",
  );
  const response = NextResponse.redirect(driveAuthorizationUrl(transaction));
  response.cookies.set(
    GOOGLE_DRIVE_COOKIE,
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
