import assert from "node:assert/strict";
import test from "node:test";
import { builtInCapabilities, capabilitySchema } from "./capabilities.ts";

const allCapabilities = capabilitySchema.options;

test("built-in capability maps only contain declared capabilities", () => {
  assert.equal(allCapabilities.length, 11);
  for (const role of ["owner", "admin", "member"] as const) {
    for (const capability of builtInCapabilities[role]) {
      assert.ok(allCapabilities.includes(capability));
    }
  }
});

test("the owner has every capability outside platform management", () => {
  const withoutPlatform = allCapabilities.filter(
    (capability) => capability !== "platform.manage",
  );
  assert.deepEqual(
    new Set(
      builtInCapabilities.owner.filter(
        (capability) => capability !== "platform.manage",
      ),
    ),
    new Set(withoutPlatform),
  );
  assert.ok(!builtInCapabilities.admin.includes("platform.manage"));
  assert.ok(!builtInCapabilities.member.includes("platform.manage"));
});

test("the admin excludes agency, billing and platform management", () => {
  const admin = new Set(builtInCapabilities.admin);
  assert.ok(!admin.has("agency.manage"));
  assert.ok(!admin.has("billing.manage"));
  assert.ok(!admin.has("platform.manage"));
  assert.deepEqual(
    admin,
    new Set(
      allCapabilities.filter(
        (capability) =>
          capability !== "agency.manage" &&
          capability !== "billing.manage" &&
          capability !== "platform.manage",
      ),
    ),
  );
});

test("the member only has conversations and reports", () => {
  assert.deepEqual(
    new Set(builtInCapabilities.member),
    new Set(["conversations.manage", "reports.view"]),
  );
});
