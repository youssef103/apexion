import { createHash } from "node:crypto";

/**
 * Pure helpers for the public marketing redirect endpoints
 * (affiliate click, trigger links). No I/O so they are unit-testable.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f\\]/;

/**
 * Resolves `to` against the request origin and only returns a same-origin
 * path+query. Anything suspicious (control chars, tab/CR/LF, backslash,
 * protocol-relative, cross-origin after URL parsing) collapses to "/".
 */
export function resolveSameOriginTarget(
  to: string | null,
  origin: string,
): string {
  const fallback = new URL("/", origin).toString();
  if (!to || to.length > 2048) return fallback;
  if (CONTROL_CHARS.test(to)) return fallback;
  if (!to.startsWith("/") || to.startsWith("//")) return fallback;
  let decoded = to;
  try {
    decoded = decodeURIComponent(to);
  } catch {
    return fallback;
  }
  if (CONTROL_CHARS.test(decoded) || decoded.startsWith("//")) return fallback;
  let target: URL;
  try {
    target = new URL(to, origin);
  } catch {
    return fallback;
  }
  if (target.origin !== new URL(origin).origin) return fallback;
  return target.toString();
}

export function clientIpFrom(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}

export function hashKey(...parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

const BOT_UA =
  /bot|crawler|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|linkedinbot|embedly|curl|wget|python-requests|headless|monitor|uptime|pingdom|lighthouse/i;

/** True for link-preview fetchers, crawlers and browser prefetch/prerender. */
export function isAutomatedRequest(headers: Headers): boolean {
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-moz") ?? ""}`;
  if (/prefetch|prerender|preview/i.test(purpose)) return true;
  const ua = headers.get("user-agent") ?? "";
  if (!ua) return true;
  return BOT_UA.test(ua);
}

/**
 * The app has no cookie-consent mechanism (no consent state is stored or read
 * anywhere), so the first-party attribution cookie is treated as strictly
 * necessary for the affiliate programme the visitor chose to follow. If a
 * consent manager is added, gate Set-Cookie on it here.
 */
export function attributionCookie(
  code: string,
  maxAgeSeconds: number,
  production: boolean,
  name: "am_id" | "am_cid" = "am_id",
): string {
  return [
    `${name}=${encodeURIComponent(code)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "SameSite=Lax",
    "HttpOnly",
    ...(production ? ["Secure"] : []),
  ].join("; ");
}

/** Reads one cookie's value from a Cookie header; null when absent or malformed. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}
