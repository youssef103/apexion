import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  featureFlagSchema,
  sitesContract,
  sitesOwnerContract,
} from "@systemcraft/shared";
import { isMutatingProcedure } from "@/platform/mcp/write-classifier";

const NEW_PROCEDURES = {
  listTemplates: "read",
  getAiUsage: "read",
  createTemplate: "write",
  removeTemplate: "write",
  aiGenerateSection: "write",
  aiRewrite: "write",
  aiSeo: "write",
  aiTranslate: "write",
} as const;

test("the new procedures are in the owner contract and the sites router", () => {
  const router = readFileSync(
    new URL("../../orpc/router.ts", import.meta.url),
    "utf8",
  );
  for (const name of Object.keys(NEW_PROCEDURES)) {
    assert.ok(name in sitesOwnerContract, `${name} in the contract`);
    assert.ok(name in sitesContract.sites, `${name} in sitesContract`);
    assert.match(
      router,
      new RegExp(`\\b${name}: site(Templates|Ai)\\.${name}\\b`),
    );
  }
});

test("reads are ungated and every AI or template write needs settings.manage", () => {
  for (const [name, kind] of Object.entries(NEW_PROCEDURES)) {
    assert.equal(
      isMutatingProcedure(name),
      kind === "write",
      `${name} is a ${kind}`,
    );
  }
  // Paid AI calls must never be classified as free reads.
  for (const name of [
    "aiGenerateSection",
    "aiRewrite",
    "aiSeo",
    "aiTranslate",
  ]) {
    assert.equal(isMutatingProcedure(name), true, name);
  }
});

test("the siteAi flag exists", () => {
  assert.ok(featureFlagSchema.options.includes("siteAi"));
});
