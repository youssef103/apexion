import "server-only";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { MediaMime } from "@systemcraft/shared";
import { requireEnv } from "./env";
import { storageClient } from "./s3";
import { presignUpload } from "./uploads";

const DOWNLOAD_TTL_SECONDS = 3600;

function mediaKeyPrefix(workspaceId: string): string {
  return `workspaces/${workspaceId}/media/`;
}

/** Keys are server-generated; a client can only ever point at its own prefix. */
export function mediaFileKey(workspaceId: string, name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  return `${mediaKeyPrefix(workspaceId)}${randomUUID()}-${clean}`;
}

/** Strict shape check: the UUID prefix plus a sanitized filename, nothing else. */
const KEY_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-zA-Z0-9._-]{1,60}$/;

export function isMediaFileKey(workspaceId: string, key: string): boolean {
  const prefix = mediaKeyPrefix(workspaceId);
  return (
    key.startsWith(prefix) && KEY_FILE_PATTERN.test(key.slice(prefix.length))
  );
}

export function presignMediaUpload(
  key: string,
  mime: MediaMime,
  size: number,
): Promise<{ uploadUrl: string; headers: Record<string, string> }> {
  return presignUpload(key, mime as Parameters<typeof presignUpload>[1], size);
}

/** Owner preview streams the object itself so the browser never treats storage as a page. */
/** Full object bytes. Preview and thumbnails need a complete body, not a live stream. */
export async function readMediaBytes(key: string): Promise<Uint8Array | null> {
  const result = await storageClient().send(
    new GetObjectCommand({
      Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
      Key: key,
    }),
  );
  if (!result.Body) return null;
  return result.Body.transformToByteArray();
}

export async function openMediaObject(
  key: string,
  range?: string,
): Promise<{
  body: ReadableStream;
  size: number | undefined;
  contentRange: string | undefined;
} | null> {
  const result = await storageClient().send(
    new GetObjectCommand({
      Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
      Key: key,
      ...(range ? { Range: range } : {}),
    }),
  );
  if (!result.Body) return null;
  return {
    body: result.Body.transformToWebStream(),
    size: result.ContentLength,
    contentRange: result.ContentRange,
  };
}

export function presignMediaDownload(key: string): Promise<string> {
  return getSignedUrl(
    storageClient(),
    new GetObjectCommand({
      Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
      Key: key,
      ResponseContentDisposition: "inline",
    }),
    { expiresIn: DOWNLOAD_TTL_SECONDS },
  );
}

/** The presigned PUT can't enforce size; HEAD-check the real object on confirm. */
export async function headMediaObject(
  key: string,
): Promise<{ size: number; mime: string | undefined } | null> {
  try {
    const head = await storageClient().send(
      new HeadObjectCommand({
        Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
        Key: key,
      }),
    );
    return { size: head.ContentLength ?? 0, mime: head.ContentType };
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      error.$metadata.httpStatusCode === 404
    ) {
      return null;
    }
    throw error;
  }
}

/** Server-side imports (URL and Google Drive) write bytes through this helper. */
export async function storeMediaBytes(
  key: string,
  bytes: Uint8Array,
  mime: string,
): Promise<void> {
  await storageClient().send(
    new PutObjectCommand({
      Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
      Key: key,
      Body: bytes,
      ContentType: mime,
    }),
  );
}

export async function deleteMediaObjectQuietly(key: string): Promise<void> {
  try {
    await storageClient().send(
      new DeleteObjectCommand({
        Bucket: requireEnv("STORAGE_UPLOADS_BUCKET"),
        Key: key,
      }),
    );
  } catch (error) {
    console.error(`Couldn't delete media object ${key}`, error);
  }
}
