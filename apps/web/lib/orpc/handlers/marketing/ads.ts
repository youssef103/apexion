import "server-only";
import {
  activateAds,
  createAdAccount,
  createAdCampaign,
  deleteAdAccount,
  deleteAdCampaign,
  deleteConnectorCredential,
  getAdAccount,
  getMarketingSettings,
  listAdAccounts,
  listAdCampaigns,
  listConnectorCredentials,
  patchAdCampaignStats,
  saveConnectorCredential,
  updateAdCampaign,
} from "@systemcraft/db";
import type {
  MarketingAdCampaign,
  MarketingCredential,
} from "@systemcraft/shared";
import { encryptSecret } from "@/lib/crypto/secrets";
import { CREDENTIAL_KIND } from "@/lib/marketing/connectors/registry";
import { getAdConnector } from "@/lib/marketing/connectors/ads/registry";
import { NO_CREDENTIAL_MESSAGE } from "@/lib/marketing/connectors/types";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "adManager";

function readableError(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : "The ad request failed.";
}

async function patchState(
  workspaceId: string,
  id: string,
  patch: Parameters<typeof patchAdCampaignStats>[2],
) {
  const updated = await patchAdCampaignStats(workspaceId, id, patch);
  if (!updated) throw new Error("This ad campaign doesn't exist.");
  return updated;
}

async function findCampaign(workspaceId: string, id: string) {
  for (let page = 1; page <= 100; page++) {
    const result = await listAdCampaigns(workspaceId, { page, pageSize: 100 });
    const found = result.items.find(
      (item: MarketingAdCampaign) => item.id === id,
    );
    if (found) return found;
    if (page * 100 >= result.total) break;
  }
  return null;
}

export const status = ownerProcedure.marketing.adManager.status.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const settings = await getMarketingSettings(context.workspaceId);
    return { activated: settings.adsActivated };
  },
);

export const activate = ownerProcedure.marketing.adManager.activate.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const settings = await activateAds(context.workspaceId);
    return { activated: settings.adsActivated };
  },
);

const accounts = {
  list: ownerProcedure.marketing.adManager.accounts.list.handler(
    ({ context }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listAdAccounts(context.workspaceId);
    },
  ),
  connect: ownerProcedure.marketing.adManager.accounts.connect.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const tokens: Record<string, string> = { accessToken: input.accessToken };
      if (input.refreshToken) tokens["refreshToken"] = input.refreshToken;
      if (input.externalId) tokens["accountId"] = input.externalId;
      const encrypted = encryptSecret(JSON.stringify(tokens));
      await saveConnectorCredential(context.workspaceId, {
        provider: input.platform,
        kind: CREDENTIAL_KIND.ads,
        encryptedTokens: encrypted.ciphertext,
        tokenIv: encrypted.iv,
        tokenTag: encrypted.tag,
        accountLabel: input.name,
      });
      return createAdAccount(context.workspaceId, {
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
      });
    },
  ),
  disconnect: ownerProcedure.marketing.adManager.accounts.disconnect.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const account = await getAdAccount(context.workspaceId, input.id);
      if (!account) throw new Error("This ad account doesn't exist.");
      const credentials = await listConnectorCredentials(context.workspaceId);
      const matching = credentials.filter(
        (credential: MarketingCredential) =>
          credential.provider === account.platform &&
          credential.kind === CREDENTIAL_KIND.ads,
      );
      await Promise.all(
        matching.map((credential: MarketingCredential) =>
          deleteConnectorCredential(context.workspaceId, credential.id),
        ),
      );
      await deleteAdAccount(context.workspaceId, input.id);
      return { success: true };
    },
  ),
};

const campaigns = {
  list: ownerProcedure.marketing.adManager.campaigns.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listAdCampaigns(context.workspaceId, input);
    },
  ),
  create: ownerProcedure.marketing.adManager.campaigns.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createAdCampaign(context.workspaceId, input);
    },
  ),
  update: ownerProcedure.marketing.adManager.campaigns.update.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...patch } = input;
      const updated = await updateAdCampaign(context.workspaceId, id, patch);
      if (!updated) throw new Error("This ad campaign doesn't exist.");
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.adManager.campaigns.remove.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!deleteAdCampaign(context.workspaceId, input.id)) {
        throw new Error("This ad campaign doesn't exist.");
      }
      return { success: true };
    },
  ),
  sync: ownerProcedure.marketing.adManager.campaigns.sync.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await findCampaign(context.workspaceId, input.id);
      if (!campaign) throw new Error("This ad campaign doesn't exist.");
      const account = await getAdAccount(
        context.workspaceId,
        campaign.accountId,
      );
      if (!account) throw new Error("This ad account doesn't exist.");

      const connector = await getAdConnector(
        context.workspaceId,
        account.platform,
      );
      if (connector.simulated) {
        return patchState(context.workspaceId, input.id, {
          stats: null,
          lastError: NO_CREDENTIAL_MESSAGE,
        });
      }
      try {
        const insights = await connector.getInsights({
          accountId: account.externalId,
          targetId: campaign.providerCampaignId ?? undefined,
        });
        return patchState(context.workspaceId, input.id, {
          stats: {
            impressions: insights.impressions,
            clicks: insights.clicks,
            spend: insights.spend,
          },
          lastError: null,
        });
      } catch (error) {
        return patchState(context.workspaceId, input.id, {
          lastError: readableError(error),
        });
      }
    },
  ),
};

export { accounts, campaigns };
