import "server-only";
import { randomUUID } from "node:crypto";
import {
  AGENT_AVATAR_MIME_TYPES,
  type AgentAvatarMimeType,
} from "@systemcraft/shared";
import { headProfileImage, deleteProfileImage } from "./agent-avatar";
import { profileImageUrl, profileImagesBucket } from "./public-url";
import { storageClient } from "./s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PutObjectCommand } from "@aws-sdk/client-s3";

const UPLOAD_URL_TTL_SECONDS = 120;

// Every upload gets a fresh key, so the object never changes under its URL.
const IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";

const EXTENSION_BY_TYPE: Record<AgentAvatarMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const KEY_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|gif)$/;

function imageKeyPrefix(workspaceId: string): string {
  return `workspaces/${workspaceId}/contact-image/`;
}

/** Whether `key` has exactly the shape `presignContactImageUpload` generates for this workspace. */
export function isContactImageKey(workspaceId: string, key: string): boolean {
  const prefix = imageKeyPrefix(workspaceId);
  return (
    key.startsWith(prefix) && KEY_FILE_PATTERN.test(key.slice(prefix.length))
  );
}

export function isContactImageMimeType(
  value: string | undefined,
): value is AgentAvatarMimeType {
  return AGENT_AVATAR_MIME_TYPES.some((type) => type === value);
}

export async function presignContactImageUpload(
  workspaceId: string,
  contentType: AgentAvatarMimeType,
  size: number,
): Promise<{
  key: string;
  uploadUrl: string;
  headers: Record<string, string>;
}> {
  const key = `${imageKeyPrefix(workspaceId)}${randomUUID()}.${EXTENSION_BY_TYPE[contentType]}`;
  const uploadUrl = await getSignedUrl(
    storageClient(),
    new PutObjectCommand({
      Bucket: profileImagesBucket(),
      Key: key,
      ContentType: contentType,
      ContentLength: size,
      CacheControl: IMAGE_CACHE_CONTROL,
    }),
    {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set([
        "content-type",
        "content-length",
        "cache-control",
      ]),
    },
  );
  return {
    key,
    uploadUrl,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": IMAGE_CACHE_CONTROL,
    },
  };
}

export { headProfileImage, deleteProfileImage, profileImageUrl };
