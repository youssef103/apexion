import assert from "node:assert/strict";
import test, { mock } from "node:test";

class AffiliateError extends Error {
  readonly code: string;
  readonly details: Record<string, string | number>;
  constructor(code: string, message: string, details: Record<string, string | number> = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
class MarketingAdCampaignNotFoundError extends Error {}
class MarketingAdAccountNotFoundError extends Error {}
class MarketingAdPixelNotFoundError extends Error {}

const state: { conversionError: unknown; locale: "en" | "ar" | null } = {
  conversionError: null,
  locale: "en",
};
const messages = {
  en: {
    currencyMismatch: "This campaign pays in {expected}, not {received}.",
    adCampaignNotFound: "This ad campaign doesn't exist in this workspace.",
    adAccountNotFound: "This ad account doesn't exist in this workspace.",
    adPixelNotFound: "This pixel isn't registered in this workspace for that platform.",
  },
  ar: {
    currencyMismatch: "تدفع هذه الحملة بعملة {expected} وليس {received}.",
    adCampaignNotFound: "هذه الحملة الإعلانية غير موجودة في مساحة العمل هذه.",
    adAccountNotFound: "حساب الإعلانات هذا غير موجود في مساحة العمل هذه.",
    adPixelNotFound: "هذا البكسل غير مسجّل في مساحة العمل هذه لهذه المنصة.",
  },
} as const;

const noop = async () => null;
// Every other db function the two handler modules import is a no-op here.
const stubs = Object.fromEntries(
  [
    "activateAds",
    "adjustAffiliateLedger",
    "approveAffiliateConversion",
    "approveAffiliatePayout",
    "approveDueAffiliateConversions",
    "cancelAffiliatePayout",
    "createAdAccount",
    "createAdCampaign",
    "createAdPixel",
    "createAffiliate",
    "createAffiliateCampaign",
    "createAffiliatePayoutBatch",
    "deleteAdAccount",
    "deleteAdPixel",
    "deleteAffiliateCampaign",
    "deleteConnectorCredential",
    "getAdAccount",
    "getAdRoi",
    "getAffiliateOverview",
    "getMarketingSettings",
    "listAdAccounts",
    "listAdCampaigns",
    "listAdConversions",
    "listAdPixels",
    "listAffiliateCampaigns",
    "listAffiliateConversions",
    "listAffiliateLedger",
    "listAffiliatePayouts",
    "listAffiliateReferrals",
    "listAffiliates",
    "listConnectorCredentials",
    "markAffiliatePayoutPaid",
    "patchAdCampaignStats",
    "reverseAffiliateConversion",
    "saveConnectorCredential",
    "updateAffiliate",
    "updateAffiliateCampaign",
  ].map((name) => [name, noop]),
);
mock.module("@systemcraft/db", {
  namedExports: {
    ...stubs,
    AffiliateError,
    MarketingAdCampaignNotFoundError,
    MarketingAdAccountNotFoundError,
    MarketingAdPixelNotFoundError,
    recordAdConversion: async () => {
      if (state.conversionError) throw state.conversionError;
      return { id: "conv" };
    },
    recordAffiliateConversion: async () => {
      if (state.conversionError) throw state.conversionError;
      return { id: "conv" };
    },
    getAdCampaignById: noop,
    updateAdCampaign: noop,
    deleteAdCampaign: async () => false,
  },
});
mock.module("next-intl/server", {
  namedExports: {
    getTranslations: async (namespace: string) => {
      assert.equal(namespace, "growth.errors");
      if (!state.locale) throw new Error("no request locale");
      const table = messages[state.locale];
      return (key: keyof typeof table, values: Record<string, string> = {}) =>
        table[key].replace(/\{(\w+)\}/g, (_m, name: string) => values[name] ?? "");
    },
  },
});
// Any `ownerProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy(
  {},
  { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) },
);
mock.module("../../procedures", { namedExports: { ownerProcedure: chain } });
mock.module("../../feature-guard", { namedExports: { assertFeature: () => {}, assertLocationFeature: () => {} } });
mock.module("../../../crypto/secrets", { namedExports: { encryptSecret: () => ({}) } });
mock.module("../../../marketing/connectors/registry", { namedExports: { CREDENTIAL_KIND: {} } });
mock.module("../../../marketing/connectors/ads/registry", { namedExports: { getAdConnector: noop } });
mock.module("../../../marketing/connectors/types", { namedExports: { NO_CREDENTIAL_MESSAGE: "" } });

const affiliates = await import("./affiliates.ts");
const ads = await import("./ads.ts");
const { ORPCError } = await import("@orpc/server");

type Call = (args: { context: unknown; input: unknown }) => Promise<unknown>;
const context = { workspaceId: "w", workspaceFeatures: {} };

async function rejection(run: () => Promise<unknown>): Promise<InstanceType<typeof ORPCError>> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof ORPCError, `expected ORPCError, got ${String(error)}`);
    return error;
  }
  assert.fail("expected a rejection");
}

test("currency_mismatch becomes BAD_REQUEST with a localised message", async () => {
  state.conversionError = new AffiliateError("currency_mismatch", "This campaign pays in USD, not EUR.", {
    expected: "USD",
    received: "EUR",
  });
  const record = affiliates.conversions.record as unknown as Call;
  state.locale = "en";
  let error = await rejection(() => record({ context, input: {} }));
  assert.equal(error.code, "BAD_REQUEST");
  assert.equal(error.message, "This campaign pays in USD, not EUR.");
  state.locale = "ar";
  error = await rejection(() => record({ context, input: {} }));
  assert.equal(error.code, "BAD_REQUEST");
  assert.equal(error.message, "تدفع هذه الحملة بعملة USD وليس EUR.");
  // Without a request locale the domain message is kept.
  state.locale = null;
  error = await rejection(() => record({ context, input: {} }));
  assert.equal(error.message, "This campaign pays in USD, not EUR.");
  state.locale = "en";
});

test("other affiliate errors keep their mapping", async () => {
  state.conversionError = new AffiliateError("not_found", "No affiliate has that code.");
  const error = await rejection(() =>
    (affiliates.conversions.record as unknown as Call)({ context, input: {} }),
  );
  assert.equal(error.code, "NOT_FOUND");
  assert.equal(error.message, "No affiliate has that code.");
});

test("ad campaign and pixel not found become NOT_FOUND in the caller's language", async () => {
  const record = ads.conversions.record as unknown as Call;
  const input = { platform: "meta", pixelId: null, campaignId: null, eventName: "x", valueMinor: 0, currency: "USD", email: null, consent: false };
  state.locale = "ar";
  state.conversionError = new MarketingAdCampaignNotFoundError("The ad campaign doesn't exist in this workspace.");
  let error = await rejection(() => record({ context, input }));
  assert.equal(error.code, "NOT_FOUND");
  assert.equal(error.message, messages.ar.adCampaignNotFound);
  state.locale = "en";
  state.conversionError = new MarketingAdPixelNotFoundError("x");
  error = await rejection(() => record({ context, input }));
  assert.equal(error.code, "NOT_FOUND");
  assert.equal(error.message, messages.en.adPixelNotFound);
});

test("campaign update and remove on a missing campaign are NOT_FOUND", async () => {
  state.locale = "en";
  const update = ads.campaigns.update as unknown as Call;
  let error = await rejection(() => update({ context, input: { id: "c" } }));
  assert.equal(error.code, "NOT_FOUND");
  assert.equal(error.message, messages.en.adCampaignNotFound);
  const remove = ads.campaigns.remove as unknown as Call;
  error = await rejection(() => remove({ context, input: { id: "c" } }));
  assert.equal(error.code, "NOT_FOUND");
});
