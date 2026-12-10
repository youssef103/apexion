import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import {
  isPrivateAddress,
  pinnedRequest,
  safeFetchBytes,
  UnsafeUrlError,
} from "./safe-fetch.ts";

test("isPrivateAddress covers IPv6 transition and special ranges", () => {
  const blocked = [
    "::", "::1",
    "::127.0.0.1", "::7f00:1", "::10.0.0.1", "::169.254.169.254", // IPv4-compatible
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:192.168.1.1", // IPv4-mapped
    "64:ff9b::7f00:1", "64:ff9b::10.0.0.1", "64:ff9b::a9fe:a9fe", // NAT64 -> private v4
    "64:ff9b:1::1", // NAT64 local-use
    "fec0::1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", // site-local, link-local, ULA, multicast
    "2002:7f00:1::", "2002:a00:1::", // 6to4 embedding private v4
    "2001:db8::1", "2001::1", // documentation, Teredo
    "100::1", "5f00::1", // outside 2000::/3
    "10.0.0.1", "172.31.255.255", "192.0.2.1", "198.51.100.7", "203.0.113.9", "169.254.169.254", "0.0.0.0", "255.255.255.255",
    "not-an-ip",
  ];
  for (const address of blocked) assert.equal(isPrivateAddress(address), true, address);
  const allowed = ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "2a00:1450:4001::200e", "64:ff9b::5db8:d822", "2002:5db8:d822::"];
  for (const address of allowed) assert.equal(isPrivateAddress(address), false, address);
});

test("pinnedRequest connects to the validated address, not whatever DNS says now", async () => {
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/plain");
    res.end(`host=${req.headers.host}`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    // "rebind.test" does not resolve anywhere; only the pinned lookup makes this reachable.
    const response = await pinnedRequest(
      new URL(`http://rebind.test:${port}/x`),
      ["127.0.0.1"],
      { headers: {}, signal: AbortSignal.timeout(3000) },
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), `host=rebind.test:${port}`);
  } finally {
    server.close();
  }
});

test("safeFetchBytes resolves once and hands the validated addresses to the transport", async () => {
  let lookups = 0;
  const resolver = async () => {
    lookups++;
    return ["93.184.216.34"];
  };
  const out = await safeFetchBytes("https://ok.example/a", {
    resolver,
    fetchImpl: async () => new Response("hi"),
  });
  assert.equal(new TextDecoder().decode(out.bytes), "hi");
  assert.equal(lookups, 1);
});

test("safeFetchBytes refuses a host whose any record is private (mixed answers)", async () => {
  await assert.rejects(
    safeFetchBytes("https://mixed.example/", {
      resolver: async () => ["93.184.216.34", "::ffff:10.0.0.1"],
      fetchImpl: async () => new Response("x"),
    }),
    UnsafeUrlError,
  );
});

test("safeFetchBytes caps streamed bodies without trusting content-length", async () => {
  const chunked: typeof fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(600));
          controller.enqueue(new Uint8Array(600));
          controller.close();
        },
      }),
    );
  await assert.rejects(
    safeFetchBytes("https://ok.example/", {
      resolver: async () => ["93.184.216.34"],
      fetchImpl: chunked,
      maxBytes: 1000,
    }),
    /too large/,
  );
});
