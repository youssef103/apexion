import assert from "node:assert/strict";
import test from "node:test";
import { FeatureDisabledError } from "../errors.ts";
import {
  featureFlagSchema,
  saveWorkspaceFeaturesSchema,
  workspaceFeaturesSchema,
} from "./features.ts";
import type { WorkspaceFeatures } from "./features.ts";

const ALL_IDS = [...featureFlagSchema.options];
const ALL_ON = workspaceFeaturesSchema.parse({
  ...Object.fromEntries(ALL_IDS.map((flag) => [flag, true])),
  disabledSocialPlatforms: [],
  disabledLocationFeatures: [],
});

test("every union flag is a boolean field of the workspace record", () => {
  assert.ok(ALL_IDS.length >= 22, "the area flags and workflows are present");
  assert.deepEqual(workspaceFeaturesSchema.parse(ALL_ON), ALL_ON);
  for (const flag of ALL_IDS) {
    assert.equal(featureFlagSchema.safeParse(flag).success, true, flag);
    const withoutOne = { ...ALL_ON } as Partial<WorkspaceFeatures>;
    delete withoutOne[flag];
    assert.equal(
      workspaceFeaturesSchema.safeParse(withoutOne).success,
      false,
      `a missing ${flag}`,
    );
  }
  for (const flag of ["crm", "pipeline ", "Pipeline", ""]) {
    assert.equal(featureFlagSchema.safeParse(flag).success, false, flag);
  }
  assert.ok(ALL_IDS.includes("workflows"), "workflows is a flag");
});

test("accepts all-on and mixed feature states exactly", () => {
  const mixed = {
    ...ALL_ON,
    pipeline: false,
    agentHandoff: false,
    workflows: false,
  };
  assert.deepEqual(workspaceFeaturesSchema.parse(mixed), mixed);
});

test("rejects non-boolean feature values and unknown keys", () => {
  assert.equal(
    workspaceFeaturesSchema.safeParse({ ...ALL_ON, knowledge: "yes" }).success,
    false,
  );
  assert.equal(
    workspaceFeaturesSchema.safeParse({ ...ALL_ON, extra: true }).success,
    false,
  );
});

test("the save input takes any subset of the flags", () => {
  assert.deepEqual(saveWorkspaceFeaturesSchema.parse({}), {});
  assert.deepEqual(saveWorkspaceFeaturesSchema.parse({ workflows: false }), {
    workflows: false,
  });
  const half = { inbox: false, knowledge: true };
  assert.deepEqual(saveWorkspaceFeaturesSchema.parse(half), half);
  for (const bad of [
    { pipeline: "off" },
    { agentHandoff: 0 },
    { disabledSocialPlatforms: ["facebook"] },
    { disabledLocationFeatures: ["bookingWidgets"] },
    { nope: true },
  ]) {
    assert.equal(
      saveWorkspaceFeaturesSchema.safeParse(bad).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the disabled error validates its flag data", async () => {
  const ok = await FeatureDisabledError.data["~standard"].validate({
    flag: "workflows",
  });
  assert.ok("value" in ok);
  assert.deepEqual(ok.value, { flag: "workflows" });

  const bad = await FeatureDisabledError.data["~standard"].validate({
    flag: "nope",
  });
  assert.ok("issues" in bad);
  assert.ok(bad.issues, "the failed data carries issues");
});

test("siteAi is a registered flag, on by default in the all-on record", () => {
  assert.equal(featureFlagSchema.safeParse("siteAi").success, true);
  assert.equal(ALL_ON.siteAi, true);
  assert.equal(workspaceFeaturesSchema.parse(ALL_ON).siteAi, true);
  assert.deepEqual(saveWorkspaceFeaturesSchema.parse({ siteAi: false }), {
    siteAi: false,
  });
});
