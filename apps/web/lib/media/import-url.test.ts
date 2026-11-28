import assert from "node:assert/strict";
import test from "node:test";
import {
  assertPublicUrl,
  downloadMediaFromUrl,
  isBlockedIp,
  MediaImportFailure,
  type RemoteResponse,
} from "./import-url.ts";

test("private, loopback, metadata and link-local addresses are blocked", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "192.168.1.1",
    "172.16.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "not-an-ip",
  ]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  assert.equal(isBlockedIp("185.199.109.133"), false);
  assert.equal(isBlockedIp("2606:4700:4700::1111"), false);
});

test("only absolute https URLs without credentials or odd ports pass", () => {
  assert.throws(
    () => assertPublicUrl("http://example.com/file.png"),
    MediaImportFailure,
  );
  assert.throws(
    () => assertPublicUrl("https://user:pass@example.com/file.png"),
    MediaImportFailure,
  );
  assert.throws(
    () => assertPublicUrl("https://example.com:8443/file.png"),
    MediaImportFailure,
  );
  assert.throws(
    () => assertPublicUrl("https://127.0.0.1/file.png"),
    MediaImportFailure,
  );
  assert.equal(
    assertPublicUrl("https://example.com/a/b.png").hostname,
    "example.com",
  );
});

function response(
  status: number,
  headers: Record<string, string> = {},
  body = new Uint8Array([1, 2, 3]),
): RemoteResponse {
  return { status, headers, body };
}

test("DNS answers are all validated before any request", async () => {
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/file.png", {
      resolveHost: async () => ["93.184.216.34", "127.0.0.1"],
      request: async () => response(200, { "content-type": "image/png" }),
    }),
    MediaImportFailure,
  );
});

test("the pinned address is used, so rebinding between answers cannot win", async () => {
  const seen: string[] = [];
  const result = await downloadMediaFromUrl("https://example.com/file.png", {
    resolveHost: async () => ["93.184.216.34", "8.8.8.8"],
    request: async ({ address }) => {
      seen.push(address);
      return response(200, { "content-type": "image/png" });
    },
  });
  assert.deepEqual(seen, ["93.184.216.34"]);
  assert.equal(result.mime, "image/png");
});

test("every redirect hop is revalidated; private redirects are refused", async () => {
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/go", {
      resolveHost: async () => ["93.184.216.34"],
      request: async () =>
        response(302, { location: "https://169.254.169.254/latest/meta-data" }),
    }),
    MediaImportFailure,
  );
});

test("downloads enforce a MIME allowlist and a byte cap", async () => {
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/page", {
      resolveHost: async () => ["93.184.216.34"],
      request: async () => response(200, { "content-type": "text/html" }),
    }),
    MediaImportFailure,
  );
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/huge.png", {
      resolveHost: async () => ["93.184.216.34"],
      request: async () =>
        response(200, {
          "content-type": "image/png",
          "content-length": "999999999",
        }),
    }),
    MediaImportFailure,
  );
});

test("failed hosts and redirect loops surface as import failures", async () => {
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/file.png", {
      resolveHost: async () => [],
      request: async () => response(200),
    }),
    MediaImportFailure,
  );
  await assert.rejects(
    downloadMediaFromUrl("https://example.com/loop", {
      resolveHost: async () => ["93.184.216.34"],
      request: async () =>
        response(302, { location: "https://example.com/loop" }),
    }),
    MediaImportFailure,
  );
});
