import {
  findCountdownBrandColors,
  findCountdownTimerForImage,
  getWorkspaceFeaturesIfExists,
} from "@systemcraft/db";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { TtlLruCache } from "@/lib/marketing/countdown/cache";
import {
  brandBoardCountdownColors,
  resolveCountdownColors,
} from "@/lib/marketing/countdown/palette";
import {
  renderCountdownGif,
  resolveCountdownWindow,
  type CountdownTemplate,
} from "@/lib/marketing/countdown/render";
import {
  countdownDigitsParam,
  countdownLanguageParam,
  readCountdownSettings,
} from "@/lib/marketing/countdown/settings";
import { expiredImageRedirect } from "@/lib/marketing/countdown/expired-image";
import { clientIpFrom, hashKey } from "@/lib/marketing/public-redirect";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";

export const runtime = "nodejs";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEMPLATES = new Set<CountdownTemplate>([
  "minimalist",
  "simple",
  "progress",
  "ring",
  "wheel",
  "deadline_dial",
  "round_grid",
  "array_view",
  "square_box",
]);
/** Images are rendered per whole second and reused for that second. */
const cache = new TtlLruCache<Uint8Array>({
  maxEntries: 500,
  maxSize: 32 * 1024 * 1024,
  ttlMs: 30_000,
});

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "public, max-age=60" },
  });
}

function gif(bytes: Uint8Array, expired: boolean): Response {
  // The encoder always allocates a plain ArrayBuffer.
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(bytes.length),
      // Countdown images go stale quickly; email clients and CDNs may hold
      // them for 30 s at most (docs: 03-architecture §5).
      "Cache-Control": expired
        ? "public, max-age=300"
        : "public, max-age=30, s-maxage=30",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Public animated countdown for emails: `GET /api/marketing/countdown/{id}/gif`
 * with optional `?e=<unix seconds>` as an evergreen timer's per-recipient
 * start, `?lang=en|ar` to override the label language and
 * `?digits=latin|arabic`. 60 one-second frames from the request time, in the
 * timer's colours or else its brand board's (default board when none is
 * linked). Expired timers return a 1×1 transparent GIF ("hide"), the
 * configured text, or for "image" a redirect to the image URL (or the final
 * zeroed frame when no image is set).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  if (!ID.test(id)) return notFound();

  const url = new URL(request.url);
  const rawStart = url.searchParams.get("e");
  const evergreenStart =
    rawStart && /^\d{1,12}$/.test(rawStart) ? Number(rawStart) : null;
  const now = Date.now();
  const second = Math.floor(now / 1000);

  const timer = await findCountdownTimerForImage(id);
  if (!timer) return notFound();
  const features = await getWorkspaceFeaturesIfExists(timer.workspaceId);
  if (!features || !isLocationFeatureEnabled(features, "countdownTimers")) {
    return notFound();
  }
  const config = readCountdownSettings(timer.settings);
  const language = countdownLanguageParam(url.searchParams.get("lang")) ?? config.language;
  const digits = countdownDigitsParam(url.searchParams.get("digits")) ?? config.digits;
  const window = resolveCountdownWindow({
    endsAt: timer.endsAt,
    createdAt: timer.createdAt,
    mode: config.mode,
    evergreenHours: config.evergreenHours,
    evergreenStart,
    now: second * 1000,
  });
  const expired = window.endMs <= second * 1000;
  if (expired && config.expiredAction === "image") {
    const redirect = expiredImageRedirect(config.expiredImageUrl, url.origin);
    if (redirect) return redirect;
  }
  const evergreenKey = config.mode === "evergreen" ? (evergreenStart ?? "now") : "";
  const key = `${id}:${timer.updatedAt}:${second}:${evergreenKey}:${language}:${digits}`;
  const cached = cache.get(key, now);
  if (cached) return gif(cached, false);

  // Rendering costs CPU, so uncached renders are limited per client.
  const visitor = hashKey(clientIpFrom(request.headers), "countdown");
  const limit = await checkSharedLimit({
    key: `countdown-gif:${visitor}`,
    limit: 120,
    windowMs: 60_000,
  }).catch(() => ({ allowed: true }));
  if (!limit.allowed) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  }

  const template = TEMPLATES.has(timer.template as CountdownTemplate)
    ? (timer.template as CountdownTemplate)
    : "minimalist";
  const explicit = config.colors;
  const needsBrand = !explicit.background || !explicit.text || !explicit.accent;
  const brandColors = needsBrand
    ? await findCountdownBrandColors(timer.workspaceId, config.brandBoardId).catch(() => null)
    : null;
  const colors = resolveCountdownColors({
    explicit,
    brand: brandColors ? brandBoardCountdownColors(brandColors) : null,
  });
  const rendered = renderCountdownGif({
    template,
    startMs: window.startMs,
    endMs: window.endMs,
    now: second * 1000,
    expiredAction: config.expiredAction,
    expiredText: config.expiredText,
    language,
    digits,
    colors,
  });
  if (!rendered.expired) cache.set(key, rendered.bytes, rendered.bytes.length, now);
  return gif(rendered.bytes, rendered.expired);
}
