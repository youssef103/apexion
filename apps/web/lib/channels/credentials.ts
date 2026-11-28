import "server-only";
import type { StoredCredentials } from "@systemcraft/db";
import {
  channelCredentialsSchema,
  type ChannelCredentials,
} from "@systemcraft/shared";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

export function encryptChannelCredentials(
  credentials: ChannelCredentials,
): StoredCredentials {
  const sealed = encryptSecret(JSON.stringify(credentials));
  return { ciphertext: sealed.ciphertext, iv: sealed.iv, tag: sealed.tag };
}

export function decryptChannelCredentials(
  stored: StoredCredentials,
): ChannelCredentials {
  const json = decryptSecret(stored.ciphertext, stored.iv, stored.tag);
  return channelCredentialsSchema.parse(JSON.parse(json));
}
