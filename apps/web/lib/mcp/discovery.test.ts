import assert from "node:assert/strict";
import test from "node:test";
import { hasMcpScope } from "@systemcraft/shared";
import {
  discoverMcpTools,
  EXPOSED_DOMAINS,
  isWriteProcedure,
} from "./discovery.ts";

const tools = discoverMcpTools();

test("discovers tools for every exposed domain", () => {
  const domains = new Set(tools.map((tool) => tool.domain));
  const expected = EXPOSED_DOMAINS;
  assert.deepEqual([...domains].sort(), [...expected].sort());
  assert.ok(tools.length > 200, `only ${tools.length} tools discovered`);
  assert.equal(new Set(tools.map((tool) => tool.name)).size, tools.length);
});

test("omits procedures whose input takes workspaceId from the caller", () => {
  const names = new Set(tools.map((tool) => tool.name));
  for (const name of [
    "sc_agencyBilling_getStatus",
    "sc_agencyBilling_createCheckout",
    "sc_agencyBilling_createPortal",
    "sc_platform_suspendWorkspace",
  ]) {
    assert.equal(names.has(name), false, `${name} must not be exposed`);
  }
});

test("does not expose test email sending to synthetic MCP accounts", () => {
  assert.equal(
    tools.some((tool) => tool.path.join(".") === "marketing.emails.sendTest"),
    false,
  );
});

test("never exposes visitor, public, tenant or token-broker domains", () => {
  const excluded = new Set([
    "widget",
    "booking",
    "portal",
    "tenant",
    "mediaPublic",
    "externalApi",
    "realtime",
    "demo",
    "owner",
  ]);
  assert.ok(tools.every((tool) => !excluded.has(tool.domain)));
  assert.ok(
    !tools.some((tool) =>
      tool.path.some((part) => part === "submit" || part === "recordPageView"),
    ),
  );
});

test("write annotations follow the router's write verbs", () => {
  for (const tool of tools) {
    const procedure = tool.path[tool.path.length - 1] ?? "";
    assert.equal(tool.isWrite, isWriteProcedure(procedure), tool.name);
  }
  assert.ok(tools.some((tool) => tool.isWrite));
  assert.ok(tools.some((tool) => !tool.isWrite));
  assert.ok(
    tools
      .filter((tool) => tool.name.includes("_delete"))
      .every((tool) => tool.isDestructive),
  );
});

test("scope gate allows a domain write only with its capability", () => {
  const billingWrite = tools.find(
    (tool) => tool.domain === "billing" && tool.isWrite,
  );
  assert.ok(billingWrite);
  assert.equal(hasMcpScope([], billingWrite.domain), false);
  assert.equal(hasMcpScope(["settings.manage"], billingWrite.domain), false);
  assert.equal(hasMcpScope(["billing.manage"], billingWrite.domain), true);
});

test("no discovered tool can take a workspace id from its input schema", () => {
  const withWorkspaceId = tools.filter((tool) => {
    const schema = tool.schema as {
      shape?: Record<string, unknown>;
    } | null;
    return schema?.shape !== undefined && "workspaceId" in schema.shape;
  });
  assert.deepEqual(
    withWorkspaceId.map((tool) => tool.name),
    [],
  );
});
