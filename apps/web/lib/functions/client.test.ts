import assert from "node:assert/strict";
import test from "node:test";
import { requestCrawlDiscovery } from "./client.ts";

process.env["DATABASE_URL"] ??=
  "postgresql://user:password@localhost:5432/systemcraft?sslmode=disable";

const workspaceId = "11111111-1111-4111-8111-111111111111";

test("requestCrawlDiscovery rejects untrusted jobs responses", async (t) => {
  const originalUrl = process.env["FUNCTIONS_URL"];
  const originalSecret = process.env["FUNCTIONS_SECRET"];
  const originalFetch = globalThis.fetch;
  t.after(() => {
    process.env["FUNCTIONS_URL"] = originalUrl;
    process.env["FUNCTIONS_SECRET"] = originalSecret;
    globalThis.fetch = originalFetch;
  });
  process.env["FUNCTIONS_URL"] = "https://jobs.example.test";
  process.env["FUNCTIONS_SECRET"] = "jobs-secret";

  let requestedUrl: string | undefined;
  let redirect: RequestRedirect | undefined;
  globalThis.fetch = (async (input, init) => {
    requestedUrl = String(input);
    redirect = init?.redirect;
    return new Response(
      JSON.stringify({ urls: [{ url: "javascript:alert(1)" }] }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  }) as typeof fetch;

  const urls = await requestCrawlDiscovery(
    workspaceId,
    "https://example.com/docs",
    "path",
  );

  assert.deepEqual(urls, []);
  assert.equal(requestedUrl, "https://jobs.example.test/crawl/discover");
  assert.equal(redirect, "error");
});
