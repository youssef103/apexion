import assert from "node:assert/strict";
import test from "node:test";
import {
  cpaFrom,
  recordAdConversionSchema,
  roasFrom,
  spendToMinor,
} from "./marketing-ads-roi.ts";

test("ROAS is revenue over spend, rounded to 2 decimals", () => {
  assert.equal(roasFrom(10_000, 25_000), 2.5);
  assert.equal(roasFrom(3, 10), 3.33);
});

test("ROAS and CPA are null when there is nothing to divide by", () => {
  assert.equal(roasFrom(0, 5000), null);
  assert.equal(cpaFrom(5000, 0), null);
  assert.equal(cpaFrom(5000, 4), 1250);
});

test("spend in major units converts to whole minor units", () => {
  assert.equal(spendToMinor(12.34), 1234);
  assert.equal(spendToMinor(0.1 + 0.2), 30);
  assert.equal(spendToMinor(Number.NaN), 0);
});

test("a conversion must state consent explicitly", () => {
  assert.equal(
    recordAdConversionSchema.safeParse({ platform: "meta", eventName: "Lead" })
      .success,
    false,
  );
  assert.equal(
    recordAdConversionSchema.safeParse({
      platform: "meta",
      eventName: "Lead",
      consent: false,
    }).success,
    true,
  );
});
