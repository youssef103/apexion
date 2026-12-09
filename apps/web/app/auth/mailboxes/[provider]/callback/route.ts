import { NextResponse, type NextRequest } from "next/server";
import { completeMailboxOAuth } from "@/features/mailboxes/server";
import {
  MAILBOX_OAUTH_COOKIE,
  openMailboxTransaction,
} from "@/features/mailboxes/oauth";
import { resolveOwnerAccess } from "@/lib/orpc/procedures";
import { settingsSectionRoute } from "@/lib/routes";
import { auth } from "@/platform/auth/server";

export const runtime = "nodejs";

/** Results land on Settings → Email, which reads the `mailbox` query param. */
function redirectToSettings(status: "connected" | "error"): NextResponse {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  const url = new URL(settingsSectionRoute("email-services"), origin);
  url.searchParams.set("mailbox", status);
  const response = NextResponse.redirect(url);
  response.cookies.set(MAILBOX_OAUTH_COOKIE, "", {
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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const provider = (await params).provider;
  const cookie = request.cookies.get(MAILBOX_OAUTH_COOKIE)?.value;
  const transaction = cookie ? openMailboxTransaction(cookie) : null;
  const returnedState = request.nextUrl.searchParams.get("state");
  if (
    !transaction ||
    transaction.provider !== provider ||
    !returnedState ||
    returnedState !== transaction.state
  ) {
    return redirectToSettings("error");
  }
  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified)
    return redirectToSettings("error");
  const access = await resolveOwnerAccess(request.headers, data.user.id);
  if (
    !access ||
    !access.capabilities.includes("integrations.manage") ||
    data.user.id !== transaction.ownerId ||
    access.workspaceId !== transaction.workspaceId
  ) {
    return redirectToSettings("error");
  }
  const code = request.nextUrl.searchParams.get("code");
  if (request.nextUrl.searchParams.has("error") || !code) {
    // The provider's own error code (e.g. access_denied), never its description.
    const reason = (request.nextUrl.searchParams.get("error") ?? "no_code")
      .replace(/[^\w.-]/g, "")
      .slice(0, 60);
    console.warn(`Mailbox sign-in (${provider}) was not completed:`, reason);
    return redirectToSettings("error");
  }
  try {
    await completeMailboxOAuth(transaction, code);
    return redirectToSettings("connected");
  } catch (error) {
    console.error(
      `Mailbox sign-in (${provider}) failed:`,
      error instanceof Error
        ? `${error.name}: ${error.message.slice(0, 300)}`
        : "unknown error",
    );
    return redirectToSettings("error");
  }
}
