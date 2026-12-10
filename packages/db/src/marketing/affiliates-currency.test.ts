import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { mock } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\.(?:ts|js|json)$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    throw error;
  }
} });

type Plan = { text: string; values: unknown[] };
const plans: Plan[] = [];
let queryRows: unknown[][] = [];
const raw = {
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({
    returnsRow: () => ({ build: (): Plan => ({ text: parts.join("?").replace(/\s+/g, " ").trim(), values }) }),
  }),
};

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const created: { table: string; data: Row }[] = [];
const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => row[k] === v);
const table = (name: string) => ({
  select: () => ({
    where: (where: Row) => {
      const chain = {
        first: async () => (tables[name] ?? []).find((row) => matches(row, where)) ?? null,
        all: async () => (tables[name] ?? []).filter((row) => matches(row, where)),
        orderBy: () => chain,
        limit: () => chain,
      };
      return chain;
    },
    create: async (data: Row) => {
      created.push({ table: name, data });
      return {
        id: "new",
        ...data,
        occurredAt: { toString: () => "2026-12-10T00:00:00Z" },
        createdAt: { toString: () => "2026-12-10T00:00:00Z" },
      };
    },
  }),
});
const orm = new Proxy({}, { get: (_t, name: string) => table(name) });
const db = {
  raw,
  runtime: () => ({ query: async (plan: Plan) => { plans.push(plan); return queryRows.shift() ?? []; } }),
  orm: { public: orm },
};
mock.module("../client.ts", { namedExports: { getDb: () => db } });

const affiliates = await import("./affiliates.ts");
const ads = await import("./ads-growth.ts");
const errors = await import("./errors.ts");

const WS = "0199aaaa-0000-7000-8000-00000000000a";
const reset = () => {
  plans.length = 0;
  queryRows = [];
  created.length = 0;
  for (const key of Object.keys(tables)) delete tables[key];
};

test("groupAffiliateBalances keeps one balance per currency and never sums across them", () => {
  const grouped = affiliates.groupAffiliateBalances(
    [
      { affiliateId: "a", currency: "usd", pendingMinor: 500 },
      { affiliateId: "a", currency: "EUR", pendingMinor: 300 },
    ],
    [
      { affiliateId: "a", currency: "USD", balanceMinor: 1000, paidMinor: 200 },
      { affiliateId: "b", currency: "GBP", balanceMinor: 50, paidMinor: 0 },
    ],
  );
  assert.deepEqual(grouped.get("a"), [
    { currency: "EUR", pendingMinor: 300, balanceMinor: 0, paidMinor: 0 },
    { currency: "USD", pendingMinor: 500, balanceMinor: 1000, paidMinor: 200 },
  ]);
  assert.deepEqual(grouped.get("b"), [
    { currency: "GBP", pendingMinor: 0, balanceMinor: 50, paidMinor: 0 },
  ]);
});

test("listAffiliates groups balance queries by affiliate and currency", async () => {
  reset();
  tables["MarketingAffiliate"] = [];
  tables["MarketingAffiliateEnrollment"] = [];
  await affiliates.listAffiliates(WS);
  const grouped = plans.filter((p) => /GROUP BY affiliate_id, currency/.test(p.text));
  assert.equal(grouped.length, 2);
});

test("recordAffiliateClick attaches the click to the campaign named by its code", async () => {
  reset();
  const first = "0199aaaa-0000-7000-8000-000000000001";
  const second = "0199aaaa-0000-7000-8000-000000000002";
  tables["MarketingAffiliate"] = [{ id: "aff", status: "active", workspaceId: WS, code: "ann" }];
  tables["MarketingAffiliateEnrollment"] = [
    { campaignId: first, workspaceId: WS, affiliateId: "aff" },
    { campaignId: second, workspaceId: WS, affiliateId: "aff" },
  ];
  tables["MarketingAffiliateCampaign"] = [
    { id: first, status: "active", cookieDays: 30, workspaceId: WS },
    { id: second, status: "active", cookieDays: 7, workspaceId: WS },
  ];
  const click = await affiliates.recordAffiliateClick(WS, "ann", second);
  assert.deepEqual(click, { affiliateId: "aff", campaignId: second, cookieDays: 7 });
  assert.equal(created[0]!.data["campaignId"], second);

  created.length = 0;
  const ambiguous = await affiliates.recordAffiliateClick(WS, "ann");
  assert.equal(ambiguous!.campaignId, null);
  assert.equal(created[0]!.data["campaignId"], null);
});

test("a currency mismatch carries the expected and received currencies", async () => {
  reset();
  tables["MarketingAffiliate"] = [{ id: "aff", status: "active", workspaceId: WS, code: "ann" }];
  tables["MarketingAffiliateCampaign"] = [
    { id: "c1", workspaceId: WS, name: "C", description: null, status: "active", attribution: "last",
      cookieDays: 30, holdDays: 30, currency: "USD",
      createdAt: { toString: () => "x" }, updatedAt: { toString: () => "x" } },
  ];
  tables["MarketingAffiliateCommissionRule"] = [];
  queryRows = [[]];
  await assert.rejects(
    affiliates.recordAffiliateConversion(WS, {
      affiliateCode: "ann", campaignId: "c1", orderRef: "o1", amountMinor: 100, currency: "eur",
    }),
    (error: unknown) =>
      error instanceof affiliates.AffiliateError &&
      error.code === "currency_mismatch" &&
      error.details["expected"] === "USD" &&
      error.details["received"] === "EUR",
  );
});

test("conversions store the provider pixel id of a pixel in this workspace and platform", async () => {
  reset();
  const rowId = "0199aaaa-0000-7000-8000-0000000000b1";
  tables["MarketingAdPixel"] = [
    { id: rowId, workspaceId: WS, platform: "meta", pixelId: "1234567890" },
  ];
  const input = {
    platform: "meta", campaignId: null, eventName: "Purchase", valueMinor: 0,
    currency: "USD", emailHash: null, consent: false, status: "blocked_no_consent" as const,
  };
  await ads.recordAdConversion(WS, { ...input, pixelId: "1234567890" });
  assert.equal(created.at(-1)!.data["pixelId"], "1234567890");
  // Our row id is accepted and stored as the provider id.
  await ads.recordAdConversion(WS, { ...input, pixelId: rowId });
  assert.equal(created.at(-1)!.data["pixelId"], "1234567890");
  // Another platform, or an unknown pixel, is rejected and nothing is stored.
  const before = created.length;
  await assert.rejects(
    ads.recordAdConversion(WS, { ...input, platform: "google", pixelId: "1234567890" }),
    errors.MarketingAdPixelNotFoundError,
  );
  await assert.rejects(
    ads.recordAdConversion(WS, { ...input, pixelId: "999" }),
    errors.MarketingAdPixelNotFoundError,
  );
  assert.equal(created.length, before);
});
