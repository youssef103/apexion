import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import type { Temporal } from "temporal-polyfill";
import {
  SELF_SERVICE_TOKEN_AUDIENCE,
  selfServiceTokenClaimsSchema,
  type SelfServiceTokenClaims,
} from "@systemcraft/shared/schemas/appointments";
import { env } from "@/platform/config/env";

const ALGORITHM = "HS256";

let cachedKey: Uint8Array | null = null;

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

/**
 * The self-service token for one appointment: an HS256 JWT signed with the
 * same server-side secret as the widget's visitor tokens but with the
 * `booking-self-service` audience, so the two token families can never be
 * mistaken for each other. It carries the appointment and workspace ids and
 * never expires; it is invalidated by clearing the stored hash on cancel.
 *
 * `issuedAt` pins the `iat` claim: booking passes the same instant it
 * persists as the appointment's `createdAt`, so a lost booking response can
 * recreate the byte-identical token from stable data alone — the raw token
 * is never stored.
 */
export async function createSelfServiceToken(input: {
  appointmentId: string;
  workspaceId: string;
  issuedAt?: Temporal.Instant;
}): Promise<string> {
  const issuedAtSeconds = input.issuedAt
    ? Math.floor(input.issuedAt.epochMilliseconds / 1000)
    : undefined;
  return new SignJWT({ wid: input.workspaceId })
    .setProtectedHeader({ alg: ALGORITHM, typ: "JWT" })
    .setSubject(input.appointmentId)
    .setAudience(SELF_SERVICE_TOKEN_AUDIENCE)
    .setIssuedAt(issuedAtSeconds)
    .sign(signingKey());
}

/**
 * Verifies the signature, audience, and claim shape; returns `null` for any
 * invalid token, including a widget token, a foreign workspace's claims, or a
 * malformed payload. The workspace identity comes only from the verified
 * claims, never from client input.
 */
export async function verifySelfServiceToken(
  token: string,
): Promise<SelfServiceTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: [ALGORITHM],
      audience: SELF_SERVICE_TOKEN_AUDIENCE,
      requiredClaims: ["iat", "sub"],
    });
    const claims = selfServiceTokenClaimsSchema.safeParse(payload);
    if (!claims.success) return null;
    return {
      appointmentId: claims.data.sub,
      workspaceId: claims.data.wid,
      issuedAt: claims.data.iat,
    };
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) return null;
    throw error;
  }
}

/** Only the hash is ever persisted, next to the appointment it opens. */
export function hashSelfServiceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** An unguessable replacement hash; no token ever matches it. */
export function invalidatedTokenHash(): string {
  return hashSelfServiceToken(randomBytes(32).toString("base64url"));
}
