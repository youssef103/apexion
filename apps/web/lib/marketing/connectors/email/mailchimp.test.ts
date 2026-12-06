import assert from "node:assert/strict";
import test from "node:test";
import { createMailchimpConnector } from "./mailchimp.ts";
import { EmailProviderUnsupportedError } from "./types.ts";

test("Mailchimp scopes catalog requests to the selected audience and validates pages", async (t) => {
  let url = "";
  let payload: unknown = {
    merge_fields: [{ tag: "VIP", name: "VIP", type: "text" }],
    total_items: 1,
  };
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    url = String(input);
    return Response.json(payload);
  });
  const connector = createMailchimpConnector({
    accessToken: "test-us1",
    listId: "default",
  });
  assert.deepEqual(
    await connector.listContactFields({ audienceId: "chosen/list" }),
    { mode: "catalog", fields: [{ id: "VIP", label: "VIP", type: "text" }] },
  );
  assert.match(
    url,
    /\/lists\/chosen%2Flist\/merge-fields\?count=1000&offset=0$/,
  );
  for (const invalid of [
    {},
    { merge_fields: [], total_items: 1 },
    { merge_fields: [null], total_items: 1 },
    { merge_fields: [], total_items: -1 },
  ]) {
    payload = invalid;
    await assert.rejects(
      connector.listContactFields({}),
      EmailProviderUnsupportedError,
    );
  }
});

test("Mailchimp renders all standard tokens and refuses unsupported mappings", () => {
  const connector = createMailchimpConnector({ accessToken: "test-us1" });
  for (const [key, tag] of [
    ["email", "EMAIL"],
    ["first_name", "FNAME"],
    ["last_name", "LNAME"],
  ]) {
    for (const context of ["subject", "text", "htmlText"] as const) {
      assert.equal(
        connector.renderCampaignToken({ namespace: "contact", key, context }),
        `*|${tag}|*`,
      );
    }
  }
  assert.equal(
    connector.renderCampaignToken({
      namespace: "custom_fields",
      key: "x",
      context: "text",
    }),
    null,
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "custom_fields",
      key: "x",
      providerFieldId: "BAD|*",
      context: "text",
    }),
    null,
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "unknown",
      context: "text",
    }),
    null,
  );
});

test("Mailchimp discovers audience merge tags as mapping keys", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      merge_fields: [{ tag: "COMPANY", name: "Company", type: "text" }],
      total_items: 1,
    }),
  );
  assert.deepEqual(
    await createMailchimpConnector({
      accessToken: "test-us1",
      listId: "audience",
    }).listContactFields({}),
    {
      mode: "catalog",
      fields: [{ id: "COMPANY", label: "Company", type: "text" }],
    },
  );
});

test("Mailchimp campaign status is conservative about nonterminal and unknown states", async (t) => {
  let status: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json({ status }));
  const connector = createMailchimpConnector({ accessToken: "test-us1" });
  for (const [providerStatus, expected] of [
    ["sent", "sent"],
    ["schedule", "scheduled"],
    ["sending", "sending"],
    ["canceled", "failed"],
    ["paused", "unknown"],
    ["future_state", "unknown"],
    [null, "unknown"],
  ]) {
    status = providerStatus;
    assert.equal(
      await connector.getCampaignStatus({ providerCampaignId: "12" }),
      expected,
    );
  }
});

test("Mailchimp renders native merge tags and rejects unsafe contexts", () => {
  const connector = createMailchimpConnector({ accessToken: "test-us1" });
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "first_name",
      context: "text",
    }),
    "*|FNAME|*",
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "custom_fields",
      key: "company",
      providerFieldId: "COMPANY",
      context: "htmlText",
    }),
    "*|COMPANY|*",
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "custom_fields",
      key: "company",
      providerFieldId: "COMPANY",
      context: "htmlUrl",
    }),
    null,
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "first_name",
      fallback: "friend",
      context: "text",
    }),
    null,
  );
});
