import "server-only";
import { randomBytes } from "node:crypto";
import { SignJWT, base64url, jwtVerify } from "jose";
import { MCP_TOKEN_PREFIX, mcpTokenSchema } from "@systemcraft/shared";
import { env } from "@/platform/config/env";

/** HS256 key shared by issuance and verification. Missing/short secrets fail closed. */
function tokenSecret(): Uint8Array {
  const secret = env.MCP_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("MCP_TOKEN_SECRET must be set to at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signMcpToken(): Promise<string> {
  const nonce = base64url.encode(randomBytes(24));
  const signed = await new SignJWT({ nonce })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .sign(tokenSecret());
  const token = `${MCP_TOKEN_PREFIX}${signed}`;
  if (!mcpTokenSchema.safeParse(token).success) {
    throw new Error("Generated MCP token has an unexpected shape");
  }
  return token;
}

/** Structural check plus signature verification; no database access. */
export async function verifyMcpSignature(token: string): Promise<boolean> {
  if (!mcpTokenSchema.safeParse(token).success) return false;
  try {
    const { payload } = await jwtVerify(
      token.slice(MCP_TOKEN_PREFIX.length),
      tokenSecret(),
      { algorithms: ["HS256"] },
    );
    return typeof payload.nonce === "string" && payload.nonce.length > 0;
  } catch {
    return false;
  }
}
