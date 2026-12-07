import assert from "node:assert/strict";
import test from "node:test";
import { createCustomerIoConnector } from "./customerio.ts";
import { createLoopsConnector } from "./loops.ts";
import { EmailProviderUnsupportedError } from "./types.ts";
import * as emailTypes from "./types.ts";
import { fakeEmailConnector } from "@/lib/marketing/connectors/fake";

const audience = { type: "resource", kind: "list", id: "temporary" } as const;
const campaign = {
  name: "n",
  subject: "s",
  html: "h",
  attemptId: "a",
  audience,
};
const token = {
  namespace: "contact",
  key: "first_name",
  context: "text",
} as const;

test("provider errors expose stable codes without provider diagnostics", () => {
  const unsupported = new EmailProviderUnsupportedError();
  assert.equal(unsupported.code, "email_provider_unsupported");
  assert.equal(
    unsupported.message,
    "Email provider capability is unsupported.",
  );
  const unknown = new emailTypes.EmailProviderOutcomeUnknownError();
  assert.equal(unknown.code, "email_provider_outcome_unknown");
  assert.equal(unknown.message, "Email provider outcome is unknown.");
});

test("shared unsupported operations fail closed without HTTP", async () => {
  const connector = emailTypes.unsupportedEmailOperations;
  await assert.rejects(
    () => connector.listContactFields({}),
    EmailProviderUnsupportedError,
  );
  await assert.rejects(
    () =>
      connector.findOrCreateCampaignAudience({
        campaignId: "c",
        attemptId: "a",
        contacts: [],
      }),
    EmailProviderUnsupportedError,
  );
  await assert.rejects(
    () =>
      connector.findCampaignAudienceByAttemptId({
        campaignId: "c",
        attemptId: "a",
      }),
    EmailProviderUnsupportedError,
  );
  await assert.rejects(
    () => connector.findCampaignByAttemptId({ attemptId: "a" }),
    EmailProviderUnsupportedError,
  );
  await assert.rejects(
    () => connector.getCampaignStatus({ providerCampaignId: "c" }),
    EmailProviderUnsupportedError,
  );
  await assert.rejects(
    () => connector.deleteCampaignAudience(audience),
    EmailProviderUnsupportedError,
  );
  assert.throws(
    () => connector.renderCampaignToken(token),
    EmailProviderUnsupportedError,
  );
});

test("Customer.io and Loops operations fail closed without HTTP", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("unexpected HTTP");
  };
  try {
    for (const factory of [createCustomerIoConnector, createLoopsConnector]) {
      const connector = factory({
        accessToken: "secret-us1",
        listId: "1",
        accountId: "1",
      });
      const operations = [
        () => connector.listContactFields({}),
        () =>
          connector.findOrCreateCampaignAudience({
            campaignId: "c",
            attemptId: "a",
            contacts: [],
          }),
        () => connector.createCampaign(campaign),
        () => connector.findCampaignByAttemptId({ attemptId: "a" }),
        () =>
          connector.findCampaignAudienceByAttemptId({
            campaignId: "c",
            attemptId: "a",
            audienceId: "1",
          }),
        () => connector.getCampaignStatus({ providerCampaignId: "c" }),
        () => connector.deleteCampaignAudience(audience),
        () =>
          connector.upsertContact({
            email: "x@example.com",
            attributes: { name: "x" },
          }),
      ];
      for (const operation of operations) {
        await assert.rejects(operation, (error: unknown) => {
          assert.ok(error instanceof EmailProviderUnsupportedError);
          assert.equal(error.code, "email_provider_unsupported");
          assert.equal(
            error.message,
            "Email provider capability is unsupported.",
          );
          return true;
        });
      }
      assert.throws(
        () => connector.renderCampaignToken(token),
        EmailProviderUnsupportedError,
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fake connector simulates the new contract without HTTP", async (t) => {
  t.mock.method(globalThis, "fetch", () => {
    throw new Error("unexpected HTTP");
  });
  assert.equal(fakeEmailConnector.simulated, true);
  assert.equal(
    await fakeEmailConnector.findCampaignAudienceByAttemptId({
      campaignId: "c",
      attemptId: "a",
    }),
    null,
  );
  assert.deepEqual(await fakeEmailConnector.listContactFields({}), {
    mode: "catalog",
    fields: [],
  });
  assert.deepEqual(
    await fakeEmailConnector.findOrCreateCampaignAudience({
      campaignId: "c",
      attemptId: "a",
      contacts: [],
    }),
    { type: "resource", kind: "list", id: "simulated-a" },
  );
  assert.equal(
    (await fakeEmailConnector.createCampaign(campaign)).providerCampaignId,
    "",
  );
  assert.equal(
    await fakeEmailConnector.findCampaignByAttemptId({ attemptId: "a" }),
    null,
  );
  assert.equal(
    await fakeEmailConnector.getCampaignStatus({ providerCampaignId: "c" }),
    "unknown",
  );
  await fakeEmailConnector.deleteCampaignAudience(audience);
  assert.equal(fakeEmailConnector.renderCampaignToken(token), null);
});
