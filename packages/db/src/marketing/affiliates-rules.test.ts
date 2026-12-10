import assert from "node:assert/strict";
import test from "node:test";
import {
  commissionFor,
  ledgerBalance,
  signedLedgerAmount,
} from "../../../shared/src/schemas/marketing-affiliates.ts";
import { pickClickCampaign, resolveOrderClaim } from "./affiliate-attribution.ts";

const base = {
  attribution: "last" as const,
  existingState: "pending" as const,
  existingReferralAt: 1000,
  claimantReferralAt: 2000,
};

test("first attribution always keeps the existing credit", () => {
  assert.equal(
    resolveOrderClaim({ ...base, attribution: "first" }),
    "keep_existing",
  );
});

test("last attribution moves a pending credit to the newer referral", () => {
  assert.equal(resolveOrderClaim(base), "replace");
  assert.equal(
    resolveOrderClaim({ ...base, claimantReferralAt: 1000 }),
    "keep_existing",
  );
  assert.equal(
    resolveOrderClaim({ ...base, claimantReferralAt: null }),
    "keep_existing",
  );
  assert.equal(
    resolveOrderClaim({ ...base, existingReferralAt: null }),
    "replace",
  );
});

test("an approved or reversed credit is never taken away", () => {
  assert.equal(
    resolveOrderClaim({ ...base, existingState: "approved" }),
    "keep_existing",
  );
  assert.equal(
    resolveOrderClaim({ ...base, existingState: "reversed" }),
    "keep_existing",
  );
});

test("commission rounding edge cases", () => {
  const pct = [{ type: "percent" as const, value: 3333, tier: 1 }];
  assert.equal(commissionFor(pct, 1, 0), 0);
  assert.equal(commissionFor(pct, 2, 0), 0);
  assert.equal(commissionFor(pct, 3, 0), 0);
  assert.equal(commissionFor(pct, 4, 0), 1);
  assert.equal(commissionFor(pct, 2_000_000_000, 0), 666_600_000);
  const full = [{ type: "percent" as const, value: 10_000, tier: 1 }];
  assert.equal(commissionFor(full, 999, 0), 999);
  const over = [{ type: "percent" as const, value: 15_000, tier: 1 }];
  assert.equal(commissionFor(over, 1000, 0), 1000);
});

test("accrue, approve, reverse and pay keep the ledger summing to the balance", () => {
  const entries = [
    { amountMinor: signedLedgerAmount("accrual", 1234) },
    { amountMinor: signedLedgerAmount("accrual", 500) },
    { amountMinor: signedLedgerAmount("reversal", 500) },
    { amountMinor: signedLedgerAmount("adjustment", -34) },
    { amountMinor: signedLedgerAmount("payout", 1000) },
  ];
  assert.equal(ledgerBalance(entries), 200);
  assert.equal(signedLedgerAmount("payout", -50), -50);
  assert.equal(signedLedgerAmount("accrual", -50), 50);
});

test("a click goes to the campaign its code names, not the first live one", () => {
  const live = [
    { id: "0199aaaa-0000-7000-8000-000000000001", cookieDays: 30 },
    { id: "0199aaaa-0000-7000-8000-000000000002", cookieDays: 7 },
  ];
  assert.deepEqual(pickClickCampaign(live, "0199AAAA-0000-7000-8000-000000000002"), {
    campaignId: "0199aaaa-0000-7000-8000-000000000002",
    cookieDays: 7,
  });
  // No code, or one the affiliate isn't live in: ambiguous, so unattributed
  // with the longest live window.
  assert.deepEqual(pickClickCampaign(live, null), { campaignId: null, cookieDays: 30 });
  assert.deepEqual(pickClickCampaign(live, "0199aaaa-0000-7000-8000-000000000009"), {
    campaignId: null,
    cookieDays: 30,
  });
  // A single live campaign is unambiguous.
  assert.deepEqual(pickClickCampaign([live[1]!], null), {
    campaignId: live[1]!.id,
    cookieDays: 7,
  });
  assert.deepEqual(pickClickCampaign([], "x"), { campaignId: null, cookieDays: 1 });
});
