import "server-only";
import * as z from "zod";
import type { ProviderConnectionRecord } from "@systemcraft/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

/** The stored credentials can't be read; the account must be connected again. */
export class ProviderCredentialsInvalidError extends Error {
  constructor(message = "The saved calendar connection is invalid.") {
    super(message);
    this.name = "ProviderCredentialsInvalidError";
  }
}

export const icsCredentialsSchema = z.object({ url: z.string().min(8) });
export const icloudCredentialsSchema = z.object({
  appleId: z.string().min(3),
  appPassword: z.string().min(8),
  /** The CalDAV calendar-home found at connect time, so lookups skip discovery. */
  homeUrl: z.string().min(8),
});
export const microsoftCredentialsSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number().int().positive(),
  scopes: z.array(z.string()).min(1),
});

export type IcsCredentials = z.infer<typeof icsCredentialsSchema>;
export type IcloudCredentials = z.infer<typeof icloudCredentialsSchema>;
export type MicrosoftCredentials = z.infer<typeof microsoftCredentialsSchema>;

export function sealCredentials(value: unknown): {
  encryptedCredentials: string;
  credentialsIv: string;
  credentialsTag: string;
} {
  const sealed = encryptSecret(JSON.stringify(value));
  return {
    encryptedCredentials: sealed.ciphertext,
    credentialsIv: sealed.iv,
    credentialsTag: sealed.tag,
  };
}

export function openCredentials<T>(
  record: Pick<
    ProviderConnectionRecord,
    "encryptedCredentials" | "credentialsIv" | "credentialsTag"
  >,
  schema: z.ZodType<T>,
): T {
  try {
    return schema.parse(
      JSON.parse(
        decryptSecret(
          record.encryptedCredentials,
          record.credentialsIv,
          record.credentialsTag,
        ),
      ),
    );
  } catch {
    throw new ProviderCredentialsInvalidError();
  }
}
