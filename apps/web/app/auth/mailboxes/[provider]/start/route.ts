import { getWorkspaceFeatures } from "@systemcraft/db";
import {
  isLocationFeatureEnabled,
  mailboxProviderFeatures,
  oauthMailboxProviderSchema,
} from "@systemcraft/shared";
import { NextResponse } from "next/server";
import {
  createMailboxTransaction,
  MAILBOX_OAUTH_COOKIE,
  mailboxAuthorizationUrl,
  mailboxOAuthConfigured,
  sealMailboxTransaction,
} from "@/features/mailboxes/oauth";
import { resolveOwnerAccess } from "@/lib/orpc/procedures";
import { routes } from "@/lib/routes";
import { auth } from "@/platform/auth/server";

export const runtime = "nodejs";

function appUrl(path: string): URL {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  return new URL(path, origin);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const provider = oauthMailboxProviderSchema.safeParse(
    (await params).provider,
  );
  if (!provider.success) return new Response(null, { status: 404 });
  if (!mailboxOAuthConfigured(provider.data)) {
    return Response.json(
      { error: "Mailbox sign-in isn't configured on this deployment." },
      { status: 503 },
    );
  }
  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return NextResponse.redirect(appUrl(routes.signIn));
  }
  // Same workspace and gate as the mailboxes.connect* procedures: the
  // selected tenant wins, and connecting needs integrations.manage.
  const access = await resolveOwnerAccess(request.headers, data.user.id);
  if (!access) return NextResponse.redirect(appUrl(routes.signIn));
  if (!access.capabilities.includes("integrations.manage")) {
    return Response.json(
      { error: "You don't have permission to connect mailboxes." },
      { status: 403 },
    );
  }

  const features = await getWorkspaceFeatures(access.workspaceId);
  if (
    !isLocationFeatureEnabled(features, mailboxProviderFeatures[provider.data])
  ) {
    return Response.json(
      { error: "This email provider is turned off for this location." },
      { status: 403 },
    );
  }

  const transaction = createMailboxTransaction({
    provider: provider.data,
    ownerId: data.user.id,
    workspaceId: access.workspaceId,
  });
  const response = NextResponse.redirect(mailboxAuthorizationUrl(transaction));
  response.cookies.set(
    MAILBOX_OAUTH_COOKIE,
    sealMailboxTransaction(transaction),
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
