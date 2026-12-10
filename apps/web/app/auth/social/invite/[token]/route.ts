import { findPendingSocialInviteByHash, getWorkspaceFeatures } from "@systemcraft/db";
import { NextResponse, type NextRequest } from "next/server";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { clientIpFrom, hashKey } from "@/lib/marketing/public-redirect";
import { socialIntegrationEnabled } from "@/lib/orpc/feature-guard";
import {
  hashOAuthState,
  startSocialOAuth,
} from "@/lib/marketing/connectors/social/oauth";
import {
  missingSocialEnv,
  SOCIAL_PROVIDERS,
} from "@/lib/marketing/connectors/social/providers";

export const runtime = "nodejs";

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(body: string, status = 200): Response {
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect your accounts</title><body style="font:16px system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem">${body}</body>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

/**
 * Public invite landing: lists the networks you can connect, then starts
 * OAuth for the inviting workspace. The invite is only consumed by a
 * completed connection, so a failed attempt can be retried.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const token = (await params).token;
  const limit = await checkSharedLimit({
    key: `social-invite:${hashKey(clientIpFrom(request.headers))}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return page("<h1>Too many attempts</h1><p>Please wait a minute and try again.</p>", 429);
  }
  const invite = await findPendingSocialInviteByHash(hashOAuthState(token));
  if (!invite) {
    return page("<h1>This invite has expired</h1><p>Ask the sender for a new link.</p>", 410);
  }
  const features = await getWorkspaceFeatures(invite.workspaceId);
  const platform = request.nextUrl.searchParams.get("platform");
  if (platform) {
    const def = SOCIAL_PROVIDERS[platform as keyof typeof SOCIAL_PROVIDERS];
    if (!def?.oauth || !socialIntegrationEnabled(features, def.platform) || missingSocialEnv(def).length > 0) {
      return page("<h1>That network isn't available</h1>", 400);
    }
    let started: { url: string; bindingCookie: string };
    try {
      started = await startSocialOAuth({
        workspaceId: invite.workspaceId,
        platform,
        inviteId: invite.id,
      });
    } catch {
      return page("<h1>Couldn't start the connection</h1><p>Please try again shortly.</p>", 429);
    }
    const response = NextResponse.redirect(started.url);
    response.headers.append("Set-Cookie", started.bindingCookie);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  const links = Object.values(SOCIAL_PROVIDERS)
    .filter((def) => def.oauth && socialIntegrationEnabled(features, def.platform) && missingSocialEnv(def).length === 0)
    .map(
      (def) =>
        `<li><a href="?platform=${esc(def.platform)}">${esc(def.platform)}</a></li>`,
    )
    .join("");
  return page(
    `<h1>Connect your accounts</h1><p>Choose a network to authorize. You'll sign in on that network's own site.</p><ul>${links || "<li>No networks are available yet.</li>"}</ul>`,
  );
}
