import "server-only";
import { getWorkspaceOwner } from "@systemcraft/db";
import type { SessionUser } from "@/lib/orpc/procedures";

export type McpAuthOverride = { user: SessionUser; workspaceId: string };

/**
 * A workspace token acts as that workspace's owner. The synthetic email is
 * never used for authorization — `verifiedProcedure` skips the session checks
 * when an override is present — but the real user id keeps capability and
 * platform-admin lookups correct in `ownerProcedure`.
 */
export async function mcpAuthOverrideForWorkspace(
  workspaceId: string,
): Promise<McpAuthOverride | null> {
  const owner = await getWorkspaceOwner(workspaceId);
  if (!owner) return null;
  return {
    user: {
      id: owner.userId,
      name: owner.name,
      email: `mcp+${workspaceId}@systemcraft.local`,
      image: owner.avatarUrl,
    },
    workspaceId,
  };
}
