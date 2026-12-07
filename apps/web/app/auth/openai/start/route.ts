import { findMembershipByUserId } from "@systemcraft/db";
import { auth } from "@/platform/auth/server";
import {
  createOpenAIOAuthTransaction,
  openAIAuthorizationUrl,
  openAIOAuthConfigured,
  sealOpenAIOAuthTransaction,
} from "@/lib/openai-oauth";
import { routes } from "@/lib/routes";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const COOKIE_NAME =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-openai-oauth"
    : "systemcraft-openai-oauth";

function appUrl(path: string): URL {
  const appOrigin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!appOrigin) throw new Error("The app origin isn't configured.");
  return new URL(path, appOrigin);
}

export async function GET() {
  if (!openAIOAuthConfigured()) {
    return Response.json(
      { error: "OpenAI sign-in isn't configured on this deployment." },
      { status: 503 },
    );
  }

  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return NextResponse.redirect(appUrl(routes.signIn));
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (!membership) return NextResponse.redirect(appUrl(routes.signIn));

  const transaction = createOpenAIOAuthTransaction({
    ownerId: data.user.id,
    workspaceId: membership.workspace.id,
  });
  const response = NextResponse.redirect(
    await openAIAuthorizationUrl(transaction),
  );
  response.cookies.set(COOKIE_NAME, sealOpenAIOAuthTransaction(transaction), {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
