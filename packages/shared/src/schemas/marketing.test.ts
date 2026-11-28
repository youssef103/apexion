import assert from "node:assert/strict";
import test from "node:test";
import { featureFlagSchema } from "./features.ts";
import {
  brandBoardTokensSchema,
  createMarketingTriggerLinkSchema,
  MARKETING_AREAS,
  marketingFlagForArea,
  sendMarketingEmailSchema,
} from "./marketing.ts";

test("every Marketing tab has a valid, unique flag and slug", () => {
  assert.equal(MARKETING_AREAS.length, 7);
  const flags = new Set<string>();
  const slugs = new Set<string>();
  for (const area of MARKETING_AREAS) {
    assert.equal(featureFlagSchema.safeParse(area.flag).success, true);
    assert.equal(marketingFlagForArea(area.slug), area.flag);
    assert.equal(flags.has(area.flag), false, `duplicate flag ${area.flag}`);
    assert.equal(slugs.has(area.slug), false, `duplicate slug ${area.slug}`);
    flags.add(area.flag);
    slugs.add(area.slug);
  }
});

test("a trigger link needs a name and an absolute URL", () => {
  assert.equal(
    createMarketingTriggerLinkSchema.safeParse({
      name: "Demo",
      url: "https://example.com",
    }).success,
    true,
  );
  assert.equal(
    createMarketingTriggerLinkSchema.safeParse({
      name: "",
      url: "https://example.com",
    }).success,
    false,
  );
  assert.equal(
    createMarketingTriggerLinkSchema.safeParse({
      name: "Demo",
      url: "not a url",
    }).success,
    false,
  );
});

test("a scheduled email must carry a send time", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const base = {
    id,
    provider: "loops" as const,
    audience: { contactIds: [] },
  };
  assert.equal(
    sendMarketingEmailSchema.safeParse({ ...base, mode: "now" }).success,
    true,
  );
  assert.equal(
    sendMarketingEmailSchema.safeParse({ ...base, mode: "schedule" }).success,
    false,
  );
  assert.equal(
    sendMarketingEmailSchema.safeParse({
      ...base,
      mode: "schedule",
      scheduledAt: "2026-12-01T10:00:00Z",
    }).success,
    true,
  );
});

test("a brand board accepts at most ten colors", () => {
  const colors = Array.from({ length: 11 }, (_, i) => ({
    name: `Color ${i}`,
    hex: "#667985FF",
  }));
  assert.equal(brandBoardTokensSchema.safeParse({ colors }).success, false);
  assert.equal(
    brandBoardTokensSchema.safeParse({ colors: colors.slice(0, 10) }).success,
    true,
  );
});
