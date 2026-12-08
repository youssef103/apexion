import assert from "node:assert/strict";
import test from "node:test";
import {
  PublicFetchError,
  fetchPublicText,
  normalizeFeedUrl,
} from "./public-text-fetch.ts";

const ok = (body: string) => ({ status: 200, headers: {}, body });

test("webcal links become https and unsafe links are refused", () => {
  assert.equal(
    normalizeFeedUrl("webcal://example.com/a.ics").protocol,
    "https:",
  );
  for (const bad of [
    "http://example.com/a.ics",
    "https://user:pw@example.com/a.ics",
    "https://example.com:8443/a.ics",
    "https://127.0.0.1/a.ics",
    "https://169.254.169.254/latest",
    "not a url",
  ]) {
    assert.throws(() => normalizeFeedUrl(bad), PublicFetchError, bad);
  }
});

test("a host with any private DNS answer is blocked before a request is made", async () => {
  let requested = false;
  await assert.rejects(
    fetchPublicText(
      "https://evil.example.com/a.ics",
      {},
      {
        resolveHost: async () => ["93.184.216.34", "10.0.0.5"],
        request: async () => {
          requested = true;
          return ok("x");
        },
      },
    ),
    (error: unknown) =>
      error instanceof PublicFetchError && error.reason === "blocked",
  );
  assert.equal(requested, false);
});

test("redirects are revalidated hop by hop and capped", async () => {
  const seen: string[] = [];
  const body = await fetchPublicText(
    "https://a.example.com/x",
    {},
    {
      resolveHost: async () => ["93.184.216.34"],
      request: async ({ url }) => {
        seen.push(url.hostname);
        return url.hostname === "a.example.com"
          ? {
              status: 302,
              headers: { location: "https://b.example.com/y" },
              body: "",
            }
          : ok("BEGIN:VCALENDAR");
      },
    },
  );
  assert.equal(body, "BEGIN:VCALENDAR");
  assert.deepEqual(seen, ["a.example.com", "b.example.com"]);

  await assert.rejects(
    fetchPublicText(
      "https://a.example.com/x",
      {},
      {
        resolveHost: async () => ["93.184.216.34"],
        request: async () => ({
          status: 302,
          headers: { location: "https://169.254.169.254/" },
          body: "",
        }),
      },
    ),
    (error: unknown) =>
      error instanceof PublicFetchError && error.reason === "blocked",
  );
});

test("non-2xx answers fail", async () => {
  await assert.rejects(
    fetchPublicText(
      "https://a.example.com/x",
      {},
      {
        resolveHost: async () => ["93.184.216.34"],
        request: async () => ({ status: 404, headers: {}, body: "" }),
      },
    ),
    (error: unknown) =>
      error instanceof PublicFetchError && error.reason === "bad_status",
  );
});
