import assert from "node:assert/strict";
import test from "node:test";
import { hasMcpScope } from "@systemcraft/shared";
import { z } from "zod";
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

test("feature flags can be read, previewed and changed over MCP", () => {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const policy = byName.get("sc_features_getPolicy");
  const preview = byName.get("sc_features_previewPolicyChanges");
  const change = byName.get("sc_features_changePolicy");
  assert.ok(policy && !policy.isWrite, "getPolicy is a read");
  assert.ok(preview && !preview.isWrite, "preview is a read");
  assert.ok(change?.isWrite, "changePolicy is a write");
  assert.equal(change?.capability, "features.manage");
  // The dashboard's batch save takes the workspace id, so it stays off MCP.
  assert.equal(byName.has("sc_features_updatePolicyBatch"), false);
});

test("tools describe themselves with the contract's summary", () => {
  const change = tools.find((tool) => tool.name === "sc_features_changePolicy");
  assert.match(change?.summary ?? "", /Turn features, sub-features and integrations on or off/);
  const described = tools.filter((tool) => tool.summary !== null).length;
  assert.ok(described / tools.length > 0.9, `only ${described} of ${tools.length} tools have a summary`);
});

test("contacts bulk actions are exposed with actionable summaries", () => {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const writes = [
    "sc_crm_sendBulkMessage",
    "sc_crm_enrollContactsInWorkflow",
    "sc_crm_setContactsCompany",
    "sc_crm_createOpportunitiesForContacts",
  ];
  for (const name of writes) {
    const tool = byName.get(name);
    assert.ok(tool?.isWrite, `${name} is a write`);
    assert.match(tool?.summary ?? "", /up to 50 contacts|for up to 50/);
  }
  const preview = byName.get("sc_crm_previewBulkMessage");
  assert.ok(preview && !preview.isWrite, "previewBulkMessage is a read");
  assert.match(preview.summary ?? "", /up to 50 contacts/);
});

test("email sending tools take rich email fields and stay writes", () => {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const expected: Record<string, string[]> = {
    sc_inbox_reply: ["bodyHtml", "cc", "bcc", "fromName"],
    sc_crm_startEmailConversation: ["bodyHtml", "cc", "bcc", "fromName"],
    // Each contact gets their own thread, so a bulk send has no Cc or Bcc.
    sc_crm_sendBulkMessage: ["bodyHtml", "fromName"],
  };
  for (const [name, fields] of Object.entries(expected)) {
    const tool = byName.get(name);
    assert.ok(tool?.isWrite, `${name} is a write`);
    const properties = Object.keys(
      (z.toJSONSchema(tool.schema as z.ZodType, { io: "input" }) as {
        properties?: Record<string, unknown>;
      }).properties ?? {},
    );
    for (const field of fields) {
      assert.ok(properties.includes(field), `${name} takes ${field}`);
    }
  }
  const bulk = z.toJSONSchema(byName.get("sc_crm_sendBulkMessage")!.schema as z.ZodType, {
    io: "input",
  }) as { properties?: Record<string, unknown> };
  assert.equal("cc" in (bulk.properties ?? {}), false);
});

test("audit log retention can be read and changed over MCP", () => {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  assert.equal(byName.get("sc_auditLogs_getSettings")?.isWrite, false);
  assert.equal(byName.get("sc_auditLogs_updateSettings")?.isWrite, true);
  assert.match(byName.get("sc_auditLogs_updateSettings")?.summary ?? "", /how many days audit events are kept/i);
});
