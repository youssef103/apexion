import "server-only";
import { createHash } from "node:crypto";
import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import * as z from "zod";
import { env } from "@/platform/config/env";

export const TENANT_SESSION_COOKIE = "sc_tenant_session";
export const AGENCY_COOKIE = "sc_agency";

const TENANT_AUDIENCE = "tenant-session";
const AGENCY_AUDIENCE = "agency-session";
const ALGORITHM = "HS256";
export const TENANT_TTL_SECONDS = 60 * 60;
const AGENCY_TTL_SECONDS = 30 * 24 * 60 * 60;

const tenantClaimsSchema = z.object({
  sub: z.string().min(1),
  wid: z.string().min(1).optional(),
  aid: z.string().min(1).optional(),
  kind: z.enum(["workspace", "agency"]),
  reason: z.string().optional(),
  iat: z.number(),
});
const agencyClaimsSchema = z.object({
  sub: z.string().min(1),
  aid: z.string().min(1),
  iat: z.number(),
});

export type TenantSessionKind = "workspace" | "agency";

export type TenantSessionClaims = {
  userId: string;
  workspaceId: string | null;
  agencyId: string | null;
  kind: TenantSessionKind;
  reason: string | null;
  issuedAt: number;
};

export type AgencySessionClaims = { userId: string; agencyId: string };

let cachedKey: Uint8Array | null = null;

/** Shares the visitor-token secret; the audience keeps the two families apart. */
function signingKey(): Uint8Array {
  if (cachedKey) return cachedKey;
  const value = env.VISITOR_TOKEN_SECRET;
  if (!value) throw new Error("VISITOR_TOKEN_SECRET is not set.");
  const key = new Uint8Array(Buffer.from(value, "base64"));
  if (key.byteLength < 32) {
    throw new Error("VISITOR_TOKEN_SECRET must be at least 32 bytes.");
  }
  cachedKey = key;
  return key;
}

/** Only this digest is stored in Postgres — never the signed token. */
export function hashTenantSession(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function signTenantSession(input: {
  userId: string;
  kind: TenantSessionKind;
  workspaceId?: string | null;
  agencyId?: string | null;
  reason?: string | null;
}): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    ...(input.workspaceId ? { wid: input.workspaceId } : {}),
    ...(input.agencyId ? { aid: input.agencyId } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
    kind: input.kind,
  })
    .setProtectedHeader({ alg: ALGORITHM, typ: "JWT" })
    .setSubject(input.userId)
    .setAudience(TENANT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + TENANT_TTL_SECONDS)
    .sign(signingKey());
  return {
    token,
    expiresAt: new Date((issuedAt + TENANT_TTL_SECONDS) * 1000),
  };
}

/** Verifies signature, expiry and audience, then validates the claim shape. */
export async function verifyTenantSession(
  token: string,
): Promise<TenantSessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: [ALGORITHM],
      audience: TENANT_AUDIENCE,
      requiredClaims: ["exp", "iat", "sub"],
    });
    const claims = tenantClaimsSchema.safeParse(payload);
    if (!claims.success) return null;
    return {
      userId: claims.data.sub,
      workspaceId: claims.data.wid ?? null,
      agencyId: claims.data.aid ?? null,
      kind: claims.data.kind,
      reason: claims.data.reason ?? null,
      issuedAt: claims.data.iat,
    };
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) return null;
    throw error;
  }
}

export async function signAgencySession(
  userId: string,
  agencyId: string,
): Promise<string> {
  return new SignJWT({ aid: agencyId })
    .setProtectedHeader({ alg: ALGORITHM, typ: "JWT" })
    .setSubject(userId)
    .setAudience(AGENCY_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${AGENCY_TTL_SECONDS}s`)
    .sign(signingKey());
}

export async function verifyAgencySession(
  token: string,
): Promise<AgencySessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: [ALGORITHM],
      audience: AGENCY_AUDIENCE,
      requiredClaims: ["iat", "sub"],
    });
    const claims = agencyClaimsSchema.safeParse(payload);
    if (!claims.success) return null;
    return { userId: claims.data.sub, agencyId: claims.data.aid };
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) return null;
    throw error;
  }
}

function parseCookie(headers: Headers, name: string): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

export function parseTenantCookie(headers: Headers): string | null {
  return parseCookie(headers, TENANT_SESSION_COOKIE);
}

export function parseAgencyCookie(headers: Headers): string | null {
  return parseCookie(headers, AGENCY_COOKIE);
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/** Called from oRPC handlers, which run inside the RPC route handler. */
export async function setTenantSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(TENANT_SESSION_COOKIE, token, cookieOptions(TENANT_TTL_SECONDS));
}

export async function clearTenantSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(TENANT_SESSION_COOKIE, "", cookieOptions(0));
}

export async function setAgencyCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(AGENCY_COOKIE, token, cookieOptions(AGENCY_TTL_SECONDS));
}
