import "server-only";
import { listMcpTokens, revokeMcpToken } from "@systemcraft/db";
import {
  capabilitySchema,
  ForbiddenError,
  type Capability,
} from "@systemcraft/shared";
import { issueMcpToken } from "@/platform/mcp/token";
import { ownerOnlyProcedure, ownerProcedure } from "../procedures";

function asRecord(record: {
  id: string;
  workspaceId: string;
  name: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}) {
  return { ...record, scopes: record.scopes as Capability[] };
}

export const scopes = ownerProcedure.mcp.scopes.handler(() =>
  capabilitySchema.options.filter(
    (capability) => capability !== "platform.manage",
  ),
);

export const list = ownerProcedure.mcp.list.handler(async ({ context }) => {
  const tokens = await listMcpTokens(context.workspaceId);
  return { tokens: tokens.map(asRecord) };
});

export const create = ownerOnlyProcedure.mcp.create.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const { token, record } = await issueMcpToken({
      workspaceId: context.workspaceId,
      name: input.name,
      scopes: input.scopes,
    });
    return { token, record: asRecord(record) };
  },
);

export const revoke = ownerOnlyProcedure.mcp.revoke.handler(
  async ({ context, input }) => {
    const ok = await revokeMcpToken(context.workspaceId, input.id);
    if (!ok) throw new ForbiddenError();
    return { ok: true as const };
  },
);
