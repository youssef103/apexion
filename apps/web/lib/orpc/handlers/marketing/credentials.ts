import "server-only";
import {
  deleteConnectorCredential,
  listConnectorCredentials,
  saveConnectorCredential,
} from "@systemcraft/db";
import { encryptSecret } from "@/lib/crypto/secrets";
import {
  isLocationFeatureEnabled,
  marketingEmailProviderFeatures,
  marketingEmailProviderSchema,
  type MarketingEmailProvider,
} from "@systemcraft/shared";
import { CREDENTIAL_KIND } from "@/lib/marketing/connectors/registry";
import {
  assertAnyFeature,
  assertFeature,
  assertLocationFeature,
} from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "marketingEmails";
// Credentials are shared by three tabs, so any active tab keeps them usable.
const CREDENTIAL_FLAGS = [
  "marketingEmails",
  "socialPlanner",
  "adManager",
] as const;

export const list = ownerProcedure.marketing.credentials.list.handler(
  ({ context }) => {
    assertAnyFeature(context.workspaceFeatures, CREDENTIAL_FLAGS);
    return listConnectorCredentials(context.workspaceId);
  },
);

export const remove = ownerProcedure.marketing.credentials.remove.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, CREDENTIAL_FLAGS);
    if (!(await deleteConnectorCredential(context.workspaceId, input.id))) {
      throw new Error("These credentials don't exist.");
    }
    return { success: true };
  },
);

export const emailProviders = ownerProcedure.marketing.emailProviders.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const credentials = await listConnectorCredentials(context.workspaceId);
    const providers = new Set<MarketingEmailProvider>();
    for (const credential of credentials) {
      if (credential.kind !== CREDENTIAL_KIND.email) continue;
      const parsed = marketingEmailProviderSchema.safeParse(
        credential.provider,
      );
      if (
        parsed.success &&
        isLocationFeatureEnabled(
          context.workspaceFeatures,
          marketingEmailProviderFeatures[parsed.data],
        )
      ) {
        providers.add(parsed.data);
      }
    }
    return [...providers];
  },
);

export const connectEmailProvider =
  ownerProcedure.marketing.connectEmailProvider.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      assertLocationFeature(
        context.workspaceFeatures,
        marketingEmailProviderFeatures[input.provider],
      );
      const encrypted = encryptSecret(input.apiKey);
      await saveConnectorCredential(context.workspaceId, {
        provider: input.provider,
        kind: CREDENTIAL_KIND.email,
        encryptedTokens: encrypted.ciphertext,
        tokenIv: encrypted.iv,
        tokenTag: encrypted.tag,
        accountLabel: input.accountLabel ?? input.provider,
      });
      return { success: true };
    },
  );
