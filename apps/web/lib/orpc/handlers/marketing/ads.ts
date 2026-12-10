import "server-only";
import { createHash } from "node:crypto";
import {
  activateAds,
  recordAdConversion,
  listAdPixels,
  listAdConversions,
  getAdRoi,
  getAdCampaignById,
  deleteAdPixel,
  createAdAccount,
  createAdCampaign,
  createAdPixel,
  deleteAdAccount,
  deleteAdCampaign,
  deleteConnectorCredential,
  getAdAccount,
  getMarketingSettings,
  MarketingAdAccountNotFoundError,
  MarketingAdCampaignNotFoundError,
  MarketingAdPixelNotFoundError,
  listAdAccounts,
  listAdCampaigns,
  listConnectorCredentials,
  patchAdCampaignStats,
  saveConnectorCredential,
  updateAdCampaign,
} from "@systemcraft/db";
import { adsProviderFeatures, marketingAdPlatformSchema, type MarketingCredential } from "@systemcraft/shared";
import { encryptSecret } from "@/lib/crypto/secrets";
import { CREDENTIAL_KIND } from "@/lib/marketing/connectors/registry";
import { getAdConnector } from "@/lib/marketing/connectors/ads/registry";
import { NO_CREDENTIAL_MESSAGE } from "@/lib/marketing/connectors/types";
import { assertFeature, assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { localizedError } from "./localized-errors";

const FLAG = "adManager";

function readableError(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : "The ad request failed.";
}

/** Not-found domain errors become NOT_FOUND with a localised message. */
async function toOrpc(error: unknown): Promise<unknown> {
  if (error instanceof MarketingAdCampaignNotFoundError) {
    return localizedError("NOT_FOUND", "adCampaignNotFound", error.message);
  }
  if (error instanceof MarketingAdAccountNotFoundError) {
    return localizedError("NOT_FOUND", "adAccountNotFound", error.message);
  }
  if (error instanceof MarketingAdPixelNotFoundError) {
    return localizedError("NOT_FOUND", "adPixelNotFound", error.message);
  }
  return error;
}

async function mapped<R>(run: () => Promise<R>): Promise<R> {
  try {
    return await run();
  } catch (error) {
    throw await toOrpc(error);
  }
}

async function patchState(
  workspaceId: string,
  id: string,
  patch: Parameters<typeof patchAdCampaignStats>[2],
) {
  const updated = await patchAdCampaignStats(workspaceId, id, patch);
  if (!updated) throw await toOrpc(new MarketingAdCampaignNotFoundError());
  return updated;
}

async function findCampaign(workspaceId: string, id: string) {
  return getAdCampaignById(workspaceId, id);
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
      assertLocationFeature(context.workspaceFeatures, adsProviderFeatures[input.platform]);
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
      if (!account) throw await toOrpc(new MarketingAdAccountNotFoundError());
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
      if (!updated) throw await toOrpc(new MarketingAdCampaignNotFoundError());
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.adManager.campaigns.remove.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await deleteAdCampaign(context.workspaceId, input.id))) {
        throw await toOrpc(new MarketingAdCampaignNotFoundError());
      }
      return { success: true };
    },
  ),
  sync: ownerProcedure.marketing.adManager.campaigns.sync.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const campaign = await findCampaign(context.workspaceId, input.id);
      if (!campaign) throw await toOrpc(new MarketingAdCampaignNotFoundError());
      const account = await getAdAccount(
        context.workspaceId,
        campaign.accountId,
      );
      if (!account) throw await toOrpc(new MarketingAdAccountNotFoundError());
      const platform = marketingAdPlatformSchema.safeParse(account.platform);
      if (platform.success) assertLocationFeature(context.workspaceFeatures, adsProviderFeatures[platform.data]);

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

const pixels = {
  list: ownerProcedure.marketing.adManager.pixels.list.handler(({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "adPixels");
    return listAdPixels(context.workspaceId);
  }),
  create: ownerProcedure.marketing.adManager.pixels.create.handler(
    ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "adPixels");
      return mapped(() => createAdPixel(context.workspaceId, input));
    },
  ),
  remove: ownerProcedure.marketing.adManager.pixels.remove.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "adPixels");
      if (!(await deleteAdPixel(context.workspaceId, input.id))) {
        throw await toOrpc(new MarketingAdPixelNotFoundError());
      }
      return { success: true };
    },
  ),
};

/** SHA-256 of the trimmed, lower-cased email, as ad platforms expect. */
function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

const conversions = {
  list: ownerProcedure.marketing.adManager.conversions.list.handler(
    ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "adConversions");
      return listAdConversions(context.workspaceId, input.limit);
    },
  ),
  // Consent-gated: with no consent nothing is hashed, stored or sent. With
  // consent the event is recorded locally as `simulated`; the connectors have
  // no conversions API call yet, so nothing leaves the app.
  record: ownerProcedure.marketing.adManager.conversions.record.handler(
    async ({ context, input }) => {
      assertLocationFeature(context.workspaceFeatures, "adConversions");
      // Foreign ids must belong to this workspace (and the pixel to the same
      // platform), so a conversion can't be attributed to, or probe, another
      // workspace's campaign or pixel. recordAdConversion enforces both and
      // stores the pixel's provider id; its errors map to NOT_FOUND here.
      return mapped(() => recordAdConversion(context.workspaceId, {
        platform: input.platform,
        pixelId: input.pixelId,
        campaignId: input.campaignId,
        eventName: input.eventName,
        valueMinor: input.valueMinor,
        currency: input.currency,
        emailHash: input.consent && input.email ? hashEmail(input.email) : null,
        consent: input.consent,
        status: input.consent ? "simulated" : "blocked_no_consent",
      }));
    },
  ),
};

const roi = ownerProcedure.marketing.adManager.roi.handler(({ context }) => {
  assertLocationFeature(context.workspaceFeatures, "adConversions");
  return getAdRoi(context.workspaceId).then((rows) => ({ rows }));
});

export { accounts, campaigns, conversions, pixels, roi };
