import assert from "node:assert/strict";
import test from "node:test";
import { currencyMinorDigits, parseMinorSum, spendToMinorFor } from "./money.ts";

test("parseMinorSum handles sums beyond int32", () => {
  assert.equal(parseMinorSum("3000000000"), 3_000_000_000);
  assert.equal(parseMinorSum("-4500000000"), -4_500_000_000);
  assert.equal(parseMinorSum("0"), 0);
  assert.equal(parseMinorSum(null), 0);
  assert.equal(parseMinorSum("12.000"), 12);
});

test("parseMinorSum refuses to lose precision", () => {
  assert.throws(() => parseMinorSum("9007199254740993"), RangeError);
  assert.throws(() => parseMinorSum("12.5"), RangeError);
  assert.throws(() => parseMinorSum("abc"), RangeError);
});

test("currency minor digits follow the currency", () => {
  assert.equal(currencyMinorDigits("USD"), 2);
  assert.equal(currencyMinorDigits("jpy"), 0);
  assert.equal(currencyMinorDigits("KWD"), 3);
  assert.equal(currencyMinorDigits("???"), 2);
});

test("spend converts to the currency's own minor unit", () => {
  assert.equal(spendToMinorFor(12.34, "USD"), 1234);
  assert.equal(spendToMinorFor(1234, "JPY"), 1234);
  assert.equal(spendToMinorFor(1.234, "KWD"), 1234);
  assert.equal(spendToMinorFor(Number.NaN, "USD"), 0);
});
