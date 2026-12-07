import assert from "node:assert/strict";
import test from "node:test";
import { createBrevoConnector } from "./brevo.ts";
import { EmailProviderUnsupportedError } from "./types.ts";

test("Brevo renders safe native contact and mapped attribute tokens", () => {
  const connector = createBrevoConnector({ accessToken: "test" });
  for (const [key, name] of [
    ["email", "EMAIL"],
    ["first_name", "FIRSTNAME"],
    ["last_name", "LASTNAME"],
  ]) {
    for (const context of ["subject", "text", "htmlText"] as const) {
      assert.equal(
        connector.renderCampaignToken({ namespace: "contact", key, context }),
        `{{ contact.${name} }}`,
      );
    }
  }
  assert.equal(
    connector.renderCampaignToken({
      namespace: "custom_fields",
      key: "company",
      providerFieldId: "COMPANY",
      context: "htmlText",
    }),
    "{{ contact.COMPANY }}",
  );
  for (const providerFieldId of [
    undefined,
    "",
    "BAD }} injection",
    "__proto__",
  ]) {
    assert.equal(
      connector.renderCampaignToken({
        namespace: "custom_fields",
        key: "company",
        providerFieldId,
        context: "text",
      }),
      null,
    );
  }
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "unknown",
      context: "text",
    }),
    null,
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "email",
      fallback: "friend",
      context: "text",
    }),
    null,
  );
  assert.equal(
    connector.renderCampaignToken({
      namespace: "contact",
      key: "email",
      context: "htmlUrl",
    }),
    null,
  );
});

test("Brevo rejects malformed contact catalogs", async (t) => {
  let payload: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(payload));
  const connector = createBrevoConnector({ accessToken: "test" });
  for (const invalid of [
    {},
    { attributes: [null] },
    { attributes: [{ name: "COMPANY", category: "normal" }] },
  ]) {
    payload = invalid;
    await assert.rejects(
      connector.listContactFields({}),
      EmailProviderUnsupportedError,
    );
  }
});

test("Brevo discovers writable normal contact attributes by name", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      attributes: [
        { name: "COMPANY", category: "normal", type: "text" },
        { name: "SCORE", category: "calculated", type: "float" },
      ],
    }),
  );
  assert.deepEqual(
    await createBrevoConnector({ accessToken: "test" }).listContactFields({}),
    {
      mode: "catalog",
      fields: [{ id: "COMPANY", label: "COMPANY", type: "text" }],
    },
  );
});

test("Brevo campaign status is conservative about nonterminal and unknown states", async (t) => {
  let status: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json({ status }));
  const connector = createBrevoConnector({ accessToken: "test" });
  for (const [providerStatus, expected] of [
    ["sent", "sent"],
    ["queued", "scheduled"],
    ["in_process", "sending"],
    ["cancelled", "failed"],
    ["suspended", "unknown"],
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
