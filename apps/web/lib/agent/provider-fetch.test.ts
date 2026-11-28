import assert from "node:assert/strict";
import test from "node:test";
import { fetchAgentProvider } from "./provider-fetch.ts";

test("provider fetch enforces exact HTTPS origins and disables redirects", async (t) => {
  const previous = process.env["AI_PROVIDER_ALLOWED_ORIGINS"];
  process.env["AI_PROVIDER_ALLOWED_ORIGINS"] = "https://partner.example:8443";
  t.after(() => {
    if (previous === undefined)
      delete process.env["AI_PROVIDER_ALLOWED_ORIGINS"];
    else process.env["AI_PROVIDER_ALLOWED_ORIGINS"] = previous;
  });
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("ok"),
  );

  for (const url of [
    "http://partner.example:8443/v1/models",
    "https://partner.example/v1/models",
    "https://other.example/v1/models",
    "https://user:password@partner.example:8443/v1/models",
  ]) {
    await assert.rejects(fetchAgentProvider(url), /AI provider origin/);
  }
  assert.equal(fetchMock.mock.callCount(), 0);

  const headers = { Authorization: "Bearer fixture" };
  const url = "https://partner.example:8443/v1/models";
  await fetchAgentProvider(url, { headers, redirect: "follow" });
  assert.deepEqual(fetchMock.mock.calls[0]?.arguments, [
    url,
    { headers, redirect: "error" },
  ]);

  delete process.env["AI_PROVIDER_ALLOWED_ORIGINS"];
  await assert.rejects(fetchAgentProvider(url), /AI provider origin/);
  await fetchAgentProvider("https://api.openai.com/v1/models");
  await fetchAgentProvider(
    "https://generativelanguage.googleapis.com/v1beta/models",
  );
  assert.equal(fetchMock.mock.callCount(), 3);
});
