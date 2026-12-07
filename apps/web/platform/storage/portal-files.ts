import "server-only";
import { randomUUID } from "node:crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PortalFileMime } from "@systemcraft/shared";
import { storageClient } from "./s3";
import { requireEnv } from "./env";
import { presignUpload, deleteUploadQuietly } from "./uploads";

const DOWNLOAD_TTL_SECONDS = 3600;

export function portalFileKey(workspaceId: string, name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  return `workspaces/${workspaceId}/portal-files/${randomUUID()}-${clean}`;
}

export function isPortalFileKey(workspaceId: string, key: string): boolean {
  return key.startsWith(`workspaces/${workspaceId}/portal-files/`);
}

export function presignPortalUpload(
  key: string,
  mime: PortalFileMime,
  size: number,
) {
  return presignUpload(key, mime as Parameters<typeof presignUpload>[1], size);
}

export function presignPortalDownload(key: string): Promise<string> {
  return getSignedUrl(
    storageClient(),
    new GetObjectCommand({
      Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
      Key: key,
    }),
    { expiresIn: DOWNLOAD_TTL_SECONDS },
  );
}

export async function deletePortalUploadQuietly(key: string): Promise<void> {
  await deleteUploadQuietly(key);
}
