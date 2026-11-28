import "server-only";
import {
  hashMcpToken,
  createMcpToken,
  resolveMcpTokenByHash,
  type McpTokenRecord,
} from "@systemcraft/db";
import { signMcpToken, verifyMcpSignature } from "./signing";

export type McpPrincipal = {
  workspaceId: string;
  scopes: string[];
  tokenHash: string;
};

/** The plaintext is returned once; only its SHA-256 hash reaches Postgres. */
export async function issueMcpToken(input: {
  workspaceId: string;
  name: string;
  scopes: string[];
}): Promise<{ token: string; record: McpTokenRecord }> {
  const token = await signMcpToken();
  const record = await createMcpToken(input.workspaceId, {
    name: input.name,
    scopes: input.scopes,
    tokenHash: hashMcpToken(token),
  });
  return { token, record };
}

/** Rejects anything that is not an `scmc_` JWT signed by this server and still active. */
export async function verifyMcpToken(
  authorization: string | null,
): Promise<McpPrincipal | null> {
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];
  if (!token || !(await verifyMcpSignature(token))) return null;

  const tokenHash = hashMcpToken(token);
  const record = await resolveMcpTokenByHash(tokenHash);
  if (!record) return null;
  return {
    workspaceId: record.workspaceId,
    scopes: record.scopes,
    tokenHash,
  };
}
