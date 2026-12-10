import assert from "node:assert/strict";
import test from "node:test";
import {
  applyLocationFeatureChanges,
  featureCatalog,
  featureFlagSchema,
  workspaceFeaturesSchema,
} from "@systemcraft/shared";
import {
  blockingReason,
  childSections,
  featureStatus,
  groupByCategory,
  searchEntries,
  summarizeEntry,
  type PolicyView,
} from "./feature-policy-model.ts";

const ALL_ON = workspaceFeaturesSchema.parse({
  ...Object.fromEntries(featureFlagSchema.options.map((flag) => [flag, true])),
  disabledSocialPlatforms: [],
  disabledLocationFeatures: [],
});
const view = (
  features = ALL_ON,
  unconfigured: PolicyView["unconfigured"] = new Set(),
): PolicyView => ({ features, unconfigured });
const inbox = featureCatalog.find((entry) => entry.id === "inbox")!;

test("a child left on under a parent that's off reads as blocked, not off", () => {
  const features = applyLocationFeatureChanges(ALL_ON, [
    { feature: "channelTelegram", enabled: false },
    { feature: "inbox", enabled: false },
  ]);
  assert.equal(featureStatus(view(features), "channelWhatsapp"), "blocked");
  assert.equal(featureStatus(view(features), "channelTelegram"), "off");
  assert.deepEqual(summarizeEntry(view(features), inbox), {
    status: "off",
    total: 6,
    on: 0,
    blocked: 5,
  });
});

test("an integration without server keys reads as not configured", () => {
  assert.equal(
    featureStatus(view(ALL_ON, new Set(["mailboxYahoo"])), "mailboxYahoo"),
    "notConfigured",
  );
});

test("SMS names the phone system as the reason it's off", () => {
  const features = applyLocationFeatureChanges(ALL_ON, [
    { feature: "phoneSystem", enabled: false },
  ]);
  assert.deepEqual(blockingReason(features, "channelSms"), {
    kind: "all",
    ids: ["phoneSystem"],
  });
  assert.equal(blockingReason(features, "channelWhatsapp"), null);
});

test("an any-of rule names every option once all are off", () => {
  const features = applyLocationFeatureChanges(
    ALL_ON,
    (["funnels", "websites", "blogs", "stores", "webinars"] as const).map(
      (feature) => ({ feature, enabled: false }),
    ),
  );
  assert.equal(blockingReason(features, "siteAi")?.kind, "any");
});

test("children are gathered under their group heading in order", () => {
  assert.deepEqual(
    childSections(inbox).map((section) => section.group),
    ["subFeatures", "channels"],
  );
});

test("affected features are grouped by category", () => {
  assert.deepEqual(
    groupByCategory(["knowledge", "chatWidget", "agent", "snippets"]),
    [
      { category: "conversations", ids: ["snippets"] },
      { category: "ai", ids: ["agent", "knowledge"] },
      { category: "sites", ids: ["chatWidget"] },
    ],
  );
});

test("search finds a feature through one of its children", () => {
  const found = searchEntries("whats", (id) =>
    id === "channelWhatsapp" ? "WhatsApp" : id,
  );
  assert.deepEqual(
    found.map((entry) => entry.id),
    ["inbox"],
  );
  assert.equal(searchEntries("  ", (id) => id).length, featureCatalog.length);
});
