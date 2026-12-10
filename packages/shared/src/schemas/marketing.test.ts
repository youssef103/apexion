import assert from "node:assert/strict";
import test from "node:test";
import { featureFlagSchema } from "./features.ts";
import {
  brandBoardTokensSchema,
  createMarketingTriggerLinkSchema,
  MARKETING_AREAS,
  marketingFlagForArea,
  sendMarketingEmailSchema,
  emailFieldMappingsSchema,
  emailProviderFieldSourceSchema,
  storedEmailFieldMappingsSchema,
} from "./marketing.ts";

test("provider mappings reject duplicate custom field IDs and unknown properties", () => {
  const mapping = { customFieldId: "11111111-1111-4111-8111-111111111111", providerFieldId: "target" };
  assert.equal(emailFieldMappingsSchema.safeParse([mapping]).success, true);
  assert.equal(
    emailFieldMappingsSchema.safeParse([mapping, mapping]).success,
    false,
  );
  assert.equal(
    emailFieldMappingsSchema.safeParse([{ ...mapping, extra: true }]).success,
    false,
  );
});

test("provider mappings enforce count and identifier bounds", () => {
  const mappings = Array.from({ length: 101 }, (_, index) => ({
    customFieldId: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
    providerFieldId: "target",
  }));
  assert.equal(emailFieldMappingsSchema.safeParse(mappings.slice(0, 100)).success, true);
  assert.equal(emailFieldMappingsSchema.safeParse(mappings).success, false);
  assert.equal(emailFieldMappingsSchema.safeParse([{ customFieldId: "x".repeat(256), providerFieldId: "target" }]).success, false);
  assert.equal(emailFieldMappingsSchema.safeParse([{ customFieldId: "not-a-uuid", providerFieldId: "target" }]).success, false);
});

test("provider field sources and stored mappings are strict", () => {
  assert.equal(
    emailProviderFieldSourceSchema.safeParse({ mode: "manualKey" }).success,
    true,
  );
  assert.equal(
    emailProviderFieldSourceSchema.safeParse({
      mode: "catalog",
      fields: [{ id: "a", label: "A" }],
    }).success,
    true,
  );
  assert.equal(
    emailProviderFieldSourceSchema.safeParse({ mode: "manualKey", fields: [] })
      .success,
    false,
  );
  assert.equal(
    storedEmailFieldMappingsSchema.safeParse({
      version: 1,
      byAudience: { account: [] },
    }).success,
    true,
  );
  assert.equal(
    storedEmailFieldMappingsSchema.safeParse({ version: 2, byAudience: {} })
      .success,
    false,
  );
});

test("every Marketing tab has a valid, unique flag and slug", () => {
  assert.equal(MARKETING_AREAS.length, 8);
  assert.equal(marketingFlagForArea("affiliates"), "affiliates");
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
