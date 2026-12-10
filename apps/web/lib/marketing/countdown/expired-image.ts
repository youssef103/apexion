import { countdownImageUrlSchema } from "@systemcraft/shared";

/**
 * Absolute URL of a timer's expired-state image, or null when none is set or
 * the stored value is not an https URL / same-origin path. The image is never
 * fetched by the server (no SSRF surface): email clients follow a redirect.
 * Same-origin paths resolve against `origin`; with no origin only https URLs.
 */
export function expiredImageTarget(value: string, origin: string | null): string | null {
  const parsed = countdownImageUrlSchema.safeParse(value);
  if (!parsed.success || parsed.data === "") return null;
  if (origin === null) {
    // Without a known app origin only absolute https URLs can be used.
    return /^https:\/\//i.test(parsed.data) ? new URL(parsed.data).toString() : null;
  }
  try {
    const url = new URL(parsed.data, origin);
    if (url.protocol === "https:") return url.toString();
    // Same-origin paths keep the app's own scheme (http in local dev).
    return parsed.data.startsWith("/") && url.origin === new URL(origin).origin
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** 302 to the expired image; cached like the other expired responses. */
export function expiredImageRedirect(value: string, origin: string): Response | null {
  const target = expiredImageTarget(value, origin);
  if (!target) return null;
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      "Cache-Control": "public, max-age=300",
      "Referrer-Policy": "no-referrer",
    },
  });
}
