import "server-only";
import { createHash } from "node:crypto";

export const PORTAL_COOKIE = "sc_portal_session";

/** The cookie carries the session id plus its secret; only the hash is stored. */
export function portalSessionCookieValue(id: string, secret: string): string {
  return `${id}.${secret}`;
}

export function hashPortalSessionValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function parsePortalCookie(headers: Headers): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === PORTAL_COOKIE) return rest.join("=") || null;
  }
  return null;
}

export function portalCookieAttributes(maxAgeSeconds: number): string {
  return [
    `${PORTAL_COOKIE}=%VALUE%`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}
