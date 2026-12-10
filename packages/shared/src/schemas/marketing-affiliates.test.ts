import assert from "node:assert/strict";
import test from "node:test";
import {
  affiliateSchema,
  commissionFor,
  commissionRuleInputSchema,
  createAffiliateCampaignSchema,
  ledgerBalance,
  recordAffiliateConversionSchema,
  signedLedgerAmount,
  suggestAffiliateCode,
} from "./marketing-affiliates.ts";

test("percent commission is in basis points and rounds down", () => {
  const rules = [{ type: "percent" as const, value: 1000, tier: 1 }];
  assert.equal(commissionFor(rules, 12_345, 0), 1234);
  assert.equal(commissionFor(rules, 1, 0), 0);
});

test("fixed commission never exceeds the sale", () => {
  const rules = [{ type: "fixed" as const, value: 5000, tier: 1 }];
  assert.equal(commissionFor(rules, 20_000, 0), 5000);
  assert.equal(commissionFor(rules, 3000, 0), 3000);
});

test("higher tiers apply once the affiliate has enough conversions", () => {
  const rules = [
    { type: "percent" as const, value: 1000, tier: 1 },
    { type: "percent" as const, value: 2000, tier: 3 },
  ];
  assert.equal(commissionFor(rules, 10_000, 0), 1000);
  assert.equal(commissionFor(rules, 10_000, 1), 1000);
  assert.equal(commissionFor(rules, 10_000, 2), 2000);
});

test("no rules or a non-positive amount pays nothing", () => {
  assert.equal(commissionFor([], 10_000, 0), 0);
  assert.equal(
    commissionFor([{ type: "percent", value: 1000, tier: 1 }], 0, 0),
    0,
  );
});

test("ledger signs are enforced and the balance is the sum of entries", () => {
  const entries = [
    { amountMinor: signedLedgerAmount("accrual", 5000) },
    { amountMinor: signedLedgerAmount("accrual", 2500) },
    { amountMinor: signedLedgerAmount("reversal", 2500) },
    { amountMinor: signedLedgerAmount("payout", 3000) },
    { amountMinor: signedLedgerAmount("adjustment", -200) },
  ];
  assert.deepEqual(
    entries.map((entry) => entry.amountMinor),
    [5000, 2500, -2500, -3000, -200],
  );
  assert.equal(ledgerBalance(entries), 1800);
});

test("balance invariant holds for any ordering of entries", () => {
  const kinds = ["accrual", "reversal", "payout", "adjustment"] as const;
  let seed = 7;
  const next = () => (seed = (seed * 48_271) % 2_147_483_647);
  for (let round = 0; round < 50; round++) {
    const entries = Array.from({ length: 20 }, () => ({
      amountMinor: signedLedgerAmount(
        kinds[next() % 4] ?? "accrual",
        (next() % 9000) + 1,
      ),
    }));
    const forward = ledgerBalance(entries);
    const backward = ledgerBalance([...entries].reverse());
    assert.equal(forward, backward);
  }
});

test("a percentage above 100% is rejected", () => {
  assert.equal(
    commissionRuleInputSchema.safeParse({ type: "percent", value: 10_001 })
      .success,
    false,
  );
  assert.equal(
    commissionRuleInputSchema.safeParse({ type: "fixed", value: 10_001 })
      .success,
    true,
  );
});

test("a campaign needs at least one commission rule", () => {
  assert.equal(
    createAffiliateCampaignSchema.safeParse({ name: "Spring", rules: [] })
      .success,
    false,
  );
});

test("a conversion needs a code, order reference and positive amount", () => {
  const base = {
    affiliateCode: "anna",
    campaignId: "0197e5a0-7b1c-7c3e-8a40-1b2c3d4e5f60",
    orderRef: "ord_1",
    amountMinor: 1000,
  };
  assert.equal(recordAffiliateConversionSchema.safeParse(base).success, true);
  assert.equal(
    recordAffiliateConversionSchema.safeParse({ ...base, amountMinor: 0 })
      .success,
    false,
  );
});

test("suggested codes are lowercase and URL-safe", () => {
  const code = suggestAffiliateCode("Åsa Müller!", "AB12-xyz");
  assert.match(code, /^[a-z0-9]{3,40}$/);
});

test("affiliate balances are reported per currency, not as one sum", () => {
  const base = {
    id: "0199aaaa-0000-7000-8000-000000000001",
    workspaceId: "0199aaaa-0000-7000-8000-000000000002",
    name: "Ann", email: "ann@example.com", code: "ann", status: "active",
    payoutMethod: null, campaignIds: [], clicks: 0, conversions: 0,
    createdAt: "2026-12-10T00:00:00Z",
  };
  const parsed = affiliateSchema.parse({
    ...base,
    balances: [
      { currency: "EUR", pendingMinor: 1, balanceMinor: 2, paidMinor: 0 },
      { currency: "USD", pendingMinor: 3, balanceMinor: 4, paidMinor: 5 },
    ],
  });
  assert.equal(parsed.balances.length, 2);
  assert.equal("balanceMinor" in parsed, false);
  assert.equal(affiliateSchema.safeParse({ ...base, balanceMinor: 6 }).success, false);
});
