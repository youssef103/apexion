import "server-only";
import crypto from "node:crypto";
import { env } from "@/platform/config/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function readKey(): Buffer {
  const raw = env.AGENT_CONFIG_SECRET;
  if (!raw) {
    throw new Error(
      "AGENT_CONFIG_SECRET is not set. Generate one with `openssl rand -base64 32`.",
    );
  }
  const fromBase64 = Buffer.from(raw, "base64");
  if (fromBase64.length === 32) return fromBase64;
  const fromHex = Buffer.from(raw, "hex");
  if (fromHex.length === 32) return fromHex;
  throw new Error(
    "AGENT_CONFIG_SECRET must be a base64- or hex-encoded 32-byte key.",
  );
}

export function encryptSecret(plaintext: string): {
  ciphertext: string;
  iv: string;
  tag: string;
} {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, readKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptSecret(
  ciphertext: string,
  iv: string,
  tag: string,
): string {
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    readKey(),
    Buffer.from(iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
