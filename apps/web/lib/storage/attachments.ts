import "server-only";
import { randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { AttachmentMime } from "@systemcraft/shared";
import { storageClient } from "./s3";

const UPLOAD_TTL_SECONDS = 300;
const DOWNLOAD_TTL_SECONDS = 3600;

/**
 * Conversation attachments never share the knowledge-base bucket: that bucket
 * has a file-created trigger which would try to ingest every visitor photo.
 */
function attachmentsBucket(): string {
  return process.env["STORAGE_ATTACHMENTS_BUCKET"] ?? "attachments";
}

export function attachmentKey(workspaceId: string, name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  return `workspaces/${workspaceId}/attachments/${randomUUID()}-${clean}`;
}

export function isAttachmentKey(workspaceId: string, key: string): boolean {
  return key.startsWith(`workspaces/${workspaceId}/attachments/`);
}

/** The browser PUTs the file with exactly these signed headers. */
export async function presignAttachmentUpload(
  key: string,
  mime: AttachmentMime,
  size: number,
): Promise<{
  uploadUrl: string;
  headers: Record<string, string>;
}> {
  const uploadUrl = await getSignedUrl(
    storageClient(),
    new PutObjectCommand({
      Bucket: attachmentsBucket(),
      Key: key,
      ContentType: mime,
      ContentLength: size,
    }),
    {
      expiresIn: UPLOAD_TTL_SECONDS,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  return {
    uploadUrl,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(size),
    },
  };
}

/** Download URL for showing an attachment and for providers fetching outbound files. */
export function presignAttachmentDownload(key: string): Promise<string> {
  return getSignedUrl(
    storageClient(),
    new GetObjectCommand({ Bucket: attachmentsBucket(), Key: key }),
    { expiresIn: DOWNLOAD_TTL_SECONDS },
  );
}

/** Inbound provider media is downloaded by the server and stored here. */
export async function storeAttachmentBytes(
  key: string,
  bytes: Uint8Array,
  mime: string,
): Promise<void> {
  await storageClient().send(
    new PutObjectCommand({
      Bucket: attachmentsBucket(),
      Key: key,
      Body: bytes,
      ContentType: mime,
    }),
  );
}
