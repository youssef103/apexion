import assert from "node:assert/strict";
import test from "node:test";
import { hasMcpScope, mcpDomainCapabilities, mcpScopeIds } from "../scopes.ts";
import { capabilitySchema } from "./capabilities.ts";
import {
  MCP_TOKEN_PREFIX,
  mcpScopesSchema,
  mcpTokenSchema,
  revokeMcpTokenSchema,
} from "./mcp.ts";

test("MCP tokens require the dedicated prefix and a signed JWT shape", () => {
  const valid = `${MCP_TOKEN_PREFIX}eyJhbGciOiJIUzI1NiJ9.eyJub25jZSI6ImFiYyJ9.c2ln`;
  assert.equal(mcpTokenSchema.safeParse(valid).success, true);
  assert.equal(mcpTokenSchema.safeParse("scpi_abc.def.ghi").success, false);
  assert.equal(mcpTokenSchema.safeParse("scmc_abc.def").success, false);
  assert.equal(mcpTokenSchema.safeParse("Bearer scmc_a.b.c").success, false);
});

test("every MCP domain maps to a declared capability scope", () => {
  for (const [domain, capability] of Object.entries(mcpDomainCapabilities)) {
    assert.ok(
      (capabilitySchema.options as readonly string[]).includes(capability),
      `${domain} uses an undeclared capability`,
    );
    assert.ok((mcpScopeIds as readonly string[]).includes(capability));
  }
});

test("scope checks gate only the matching capability", () => {
  assert.equal(hasMcpScope([], "workspace"), false);
  assert.equal(hasMcpScope(["settings.manage"], "workspace"), true);
  assert.equal(hasMcpScope(["settings.manage"], "billing"), false);
  assert.equal(hasMcpScope(["billing.manage"], "billing"), true);
});

test("scope input rejects duplicates and unknown capabilities", () => {
  assert.equal(
    mcpScopesSchema.safeParse(["settings.manage", "billing.manage"]).success,
    true,
  );
  assert.equal(
    mcpScopesSchema.safeParse(["settings.manage", "settings.manage"]).success,
    false,
  );
  assert.equal(mcpScopesSchema.safeParse(["admin:all"]).success, false);
  assert.equal(
    revokeMcpTokenSchema.safeParse({ id: "not-a-uuid" }).success,
    false,
  );
});
