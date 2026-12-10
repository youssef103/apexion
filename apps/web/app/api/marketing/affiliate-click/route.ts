import {
  getWorkspaceFeaturesIfExists,
  recordAffiliateClick,
} from "@systemcraft/db";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import {
  attributionCookie,
  clientIpFrom,
  hashKey,
  readCookie,
  resolveSameOriginTarget,
} from "@/lib/marketing/public-redirect";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9_-]{2,40}$/;

/**
 * Affiliate attribution entry point:
 * /api/marketing/affiliate-click?ws=<workspace>&am_id=<code>&am_cid=<campaign>&to=/path
 * Records the click against the campaign named by `am_cid` (or the visitor's
 * existing `am_cid` cookie), sets the `am_id` (and, when a campaign matched,
 * `am_cid`) cookies for that campaign's window and redirects to a same-origin
 * landing path. Unknown, inactive or rate-limited requests just redirect
 * without attribution.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const ws = url.searchParams.get("ws") ?? "";
  const code = (url.searchParams.get("am_id") ?? "").toLowerCase();
  const rawCampaign =
    url.searchParams.get("am_cid") ?? readCookie(request.headers.get("cookie"), "am_cid");
  const campaignCode = rawCampaign && UUID.test(rawCampaign) ? rawCampaign.toLowerCase() : null;
  const location = resolveSameOriginTarget(url.searchParams.get("to"), url.origin);
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (UUID.test(ws) && CODE.test(code)) {
    try {
      const limit = await checkSharedLimit({
        key: `affiliate-click:${hashKey(clientIpFrom(request.headers))}`,
        limit: 60,
        windowMs: 60_000,
      });
      const features = limit.allowed
        ? await getWorkspaceFeaturesIfExists(ws)
        : null;
      if (
        limit.allowed &&
        features &&
        isLocationFeatureEnabled(features, "affiliates")
      ) {
        const click = await recordAffiliateClick(ws, code, campaignCode);
        if (click) {
          const maxAge = Math.max(1, click.cookieDays) * 86_400;
          const production = process.env.NODE_ENV === "production";
          headers.append("Set-Cookie", attributionCookie(code, maxAge, production));
          if (click.campaignId) {
            headers.append(
              "Set-Cookie",
              attributionCookie(click.campaignId, maxAge, production, "am_cid"),
            );
          }
        }
      }
    } catch {
      // Attribution must never break the visitor's navigation.
    }
  }
  return new Response(null, { status: 302, headers });
}
