import { randomUUID } from "node:crypto";

export function attachmentKey(workspaceId: string, name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  return `workspaces/${workspaceId}/attachments/${randomUUID()}-${clean}`;
}

/** A key is only ours to serve when it sits under this workspace's attachment prefix. */
export function isAttachmentKey(workspaceId: string, key: string): boolean {
  return key.startsWith(`workspaces/${workspaceId}/attachments/`);
}

/** Visitor-uploaded chat attachments live under the visitor's own segment. */
export function visitorAttachmentKey(
  workspaceId: string,
  visitorId: string,
  name: string,
): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  return `workspaces/${workspaceId}/attachments/${visitorId}/${randomUUID()}-${clean}`;
}

/** A widget send may only reference files the caller's own visitor uploaded. */
export function isVisitorAttachmentKey(
  workspaceId: string,
  visitorId: string,
  key: string,
): boolean {
  return key.startsWith(`workspaces/${workspaceId}/attachments/${visitorId}/`);
}

/** The first key that isn't under this workspace's attachment prefix, if any. */
export function findForeignAttachmentKey(
  workspaceId: string,
  keys: readonly string[],
): string | null {
  return keys.find((key) => !isAttachmentKey(workspaceId, key)) ?? null;
}
