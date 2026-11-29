import { randomUUID } from "node:crypto";

export function attachmentKey(workspaceId: string, name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  return `workspaces/${workspaceId}/attachments/${randomUUID()}-${clean}`;
}

/** A key is only ours to serve when it sits under this workspace's attachment prefix. */
export function isAttachmentKey(workspaceId: string, key: string): boolean {
  return key.startsWith(`workspaces/${workspaceId}/attachments/`);
}

/** The first key that isn't under this workspace's attachment prefix, if any. */
export function findForeignAttachmentKey(
  workspaceId: string,
  keys: readonly string[],
): string | null {
  return keys.find((key) => !isAttachmentKey(workspaceId, key)) ?? null;
}
