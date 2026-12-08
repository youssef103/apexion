import "server-only";
import { upsertProviderConnection } from "@systemcraft/db";
import { sealCredentials } from "../calendar-providers/credentials";
import { graphProfile } from "./graph";
import type { MicrosoftTokens } from "./oauth";

/** Saves a signed-in Microsoft account; signing in again refreshes the same row. */
export async function saveMicrosoftConnection(
  workspaceId: string,
  tokens: MicrosoftTokens,
): Promise<void> {
  const profile = await graphProfile(tokens.accessToken);
  await upsertProviderConnection(workspaceId, {
    provider: "microsoft",
    accountKey: profile.id,
    label: profile.label,
    ...sealCredentials(tokens),
  });
}
