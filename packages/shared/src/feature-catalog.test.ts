import assert from "node:assert/strict";
import test from "node:test";
import { featureCatalog } from "./feature-catalog.ts";
import {
  applyLocationFeatureChanges,
  isLocationFeatureEnabled,
  locationFeatureDependency,
  previewLocationFeatureChanges,
  previewLocationFeatureDisable,
} from "./location-features.ts";
import {
  featureFlagSchema,
  locationFeatureSchema,
  workspaceFeaturesSchema,
  type LocationFeatureId,
} from "./schemas/features.ts";

const ALL_ON = workspaceFeaturesSchema.parse({
  ...Object.fromEntries(featureFlagSchema.options.map((flag) => [flag, true])),
  disabledSocialPlatforms: [],
  disabledLocationFeatures: [],
});

const catalogIds = featureCatalog.flatMap((entry) => [
  entry.id,
  ...entry.children.map((child) => child.id),
]);

test("the catalog lists every feature exactly once", () => {
  assert.equal(new Set(catalogIds).size, catalogIds.length, "no duplicates");
  assert.deepEqual(
    [...catalogIds].sort(),
    [...locationFeatureSchema.options].sort(),
  );
});

test("every dependency names a real feature and the graph has no cycles", () => {
  const ids = new Set<string>(locationFeatureSchema.options);
  const visiting = new Set<LocationFeatureId>();
  const done = new Set<LocationFeatureId>();
  const visit = (id: LocationFeatureId): void => {
    if (done.has(id)) return;
    assert.ok(!visiting.has(id), `cycle through ${id}`);
    visiting.add(id);
    const rule = locationFeatureDependency(id);
    for (const next of [...rule.all, ...rule.any]) {
      assert.ok(ids.has(next), `${id} depends on unknown ${next}`);
      visit(next);
    }
    visiting.delete(id);
    done.add(id);
  };
  locationFeatureSchema.options.forEach(visit);
});

test("turning a parent off blocks each of its children", () => {
  for (const entry of featureCatalog) {
    const off = applyLocationFeatureChanges(ALL_ON, [
      { feature: entry.id, enabled: false },
    ]);
    for (const child of entry.children) {
      assert.equal(
        isLocationFeatureEnabled(off, child.id),
        false,
        `${entry.id} → ${child.id}`,
      );
    }
  }
});

test("a parent switched back on restores each child's own choice", () => {
  const telegramOff = applyLocationFeatureChanges(ALL_ON, [
    { feature: "channelTelegram", enabled: false },
  ]);
  const inboxOff = applyLocationFeatureChanges(telegramOff, [
    { feature: "inbox", enabled: false },
  ]);
  assert.equal(isLocationFeatureEnabled(inboxOff, "channelWhatsapp"), false);
  const back = applyLocationFeatureChanges(inboxOff, [
    { feature: "inbox", enabled: true },
  ]);
  assert.equal(isLocationFeatureEnabled(back, "channelWhatsapp"), true);
  assert.equal(isLocationFeatureEnabled(back, "channelTelegram"), false);
});

test("turning off Inbox reports what else stops working", () => {
  const affected = previewLocationFeatureDisable(ALL_ON, "inbox");
  for (const id of [
    "agent",
    "knowledge",
    "agentHandoff",
    "snippets",
    "chatWidget",
    "channelSms",
    "channelWhatsapp",
    "inboxEmail",
    "reportAgent",
    "agentOpenai",
  ] as const) {
    assert.ok(affected.includes(id), id);
  }
  assert.ok(!affected.includes("inbox"), "the feature itself is not listed");
  assert.ok(!affected.includes("contacts"));
});

test("turning off the phone system stops SMS, voice and the call report", () => {
  const affected = previewLocationFeatureDisable(ALL_ON, "phoneSystem");
  assert.deepEqual(
    [...affected].sort(),
    [
      "channelSms",
      "reportCall",
      "voiceAi",
      "voiceCalls",
      "voiceChatterbox",
      "voiceElevenlabs",
    ].sort(),
  );
});

test("an any-of rule only breaks when its last option goes", () => {
  const changes = (["funnels", "websites", "blogs", "stores"] as const).map(
    (feature) => ({ feature, enabled: false }),
  );
  assert.deepEqual(previewLocationFeatureChanges(ALL_ON, changes), []);
  const last = previewLocationFeatureChanges(ALL_ON, [
    ...changes,
    { feature: "webinars", enabled: false },
  ]);
  assert.deepEqual([...last].sort(), ["analytics", "siteAi"]);
});

test("batch changes apply core, location and social ids together", () => {
  const next = applyLocationFeatureChanges(ALL_ON, [
    { feature: "socialPlanner", enabled: false },
    { feature: "social:tiktok", enabled: false },
    { feature: "socialRss", enabled: false },
    { feature: "socialRss", enabled: true },
  ]);
  assert.equal(next.socialPlanner, false);
  assert.deepEqual(next.disabledSocialPlatforms, ["tiktok"]);
  assert.deepEqual(next.disabledLocationFeatures, []);
  assert.equal(ALL_ON.socialPlanner, true, "the input is not changed");
});
