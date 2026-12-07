import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import {
  assertPublicIpAddress,
  FetchUrlError,
  fetchUrl,
  type FetchUrlDeps,
  type FetchUrlRequest,
  type FetchUrlResponse,
} from "./fetch-url.ts";

// A fake transport. Each scripted step runs before the response callback fires
// (setting status/headers) and may return a "drive" function that runs after
// the caller attached its listeners (emitting body data and end like a real
// IncomingMessage).
type RecordedRequest = {
  protocol: "http:" | "https:";
  options: Record<string, unknown>;
  response: EventEmitter & FetchUrlResponse & { destroys: number };
};

type Drive = (recorded: RecordedRequest) => void;

type Transport = {
  requests: RecordedRequest[];
  lookups: string[];
  script: Array<(recorded: RecordedRequest) => Drive | void>;
  lookupAnswer: (hostname: string) => { address: string; family: 4 | 6 }[];
  /** Simulates a slow resolver, in milliseconds. */
  lookupDelayMs?: number;
};

function fakeResponse(
  init: { statusCode?: number; headers?: Record<string, string> } = {},
): EventEmitter & FetchUrlResponse & { destroys: number } {
  const emitter = new EventEmitter() as EventEmitter &
    FetchUrlResponse & { destroys: number };
  emitter.destroys = 0;
  emitter.statusCode = init.statusCode ?? 200;
  emitter.headers = init.headers ?? {};
  emitter.destroy = (error) => {
    emitter.destroys++;
    if (error) emitter.emit("error", error);
    return emitter;
  };
  emitter.pipe = (destination) => {
    emitter.on("data", (chunk) => {
      destination.write(chunk);
    });
    emitter.on("end", () => {
      destination.end();
    });
    return destination;
  };
  return emitter;
}

function makeDeps(transport: Transport): FetchUrlDeps {
  return {
    lookup: (hostname, _options, callback) => {
      transport.lookups.push(hostname);
      const answer = transport.lookupAnswer(hostname);
      if (transport.lookupDelayMs) {
        setTimeout(() => callback(null, answer), transport.lookupDelayMs);
        return;
      }
      callback(null, answer);
    },
    request: (protocol, options, callback) => {
      const recorded: RecordedRequest = {
        protocol,
        options: options as Record<string, unknown>,
        response: fakeResponse(),
      };
      const step = transport.script[transport.requests.length];
      transport.requests.push(recorded);
      if (!step) {
        throw new Error(
          `Unexpected request ${transport.requests.length} in the test script`,
        );
      }
      const drive = step(recorded);
      callback(recorded.response);
      if (drive) setImmediate(() => void drive(recorded));
      const request = new EventEmitter() as EventEmitter & FetchUrlRequest;
      request.destroy = () => request;
      return request;
    },
  };
}

const PUBLIC = { address: "93.184.216.34", family: 4 as const };

const URL_OK = "https://example.com/handbook.pdf";

test("rejects credentials, unsupported protocols, and invalid URLs before any request", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [],
    lookupAnswer: () => [PUBLIC],
  };
  for (const url of [
    "https://user:pass@example.com/doc.pdf",
    "https://user@example.com/doc.pdf",
    "ftp://example.com/doc.pdf",
    "file:///etc/passwd",
    "not a url",
  ]) {
    await assert.rejects(
      fetchUrl(url, { maxBytes: 1000 }, makeDeps(transport)),
      FetchUrlError,
    );
  }
  assert.equal(transport.requests.length, 0);
  assert.equal(transport.lookups.length, 0);
});

test("rejects every reserved IPv4 answer", () => {
  const reserved = [
    "0.1.2.3",
    "10.1.2.3",
    "100.64.1.2",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.9",
    "172.31.255.255",
    "192.0.0.9",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.9",
    "224.0.0.22",
    "240.0.0.1",
    "255.255.255.255",
  ];
  for (const address of reserved) {
    assert.equal(
      assertPublicIpAddress(address),
      false,
      `expected ${address} to be blocked`,
    );
  }
  for (const address of ["1.1.1.1", "8.8.8.8", "203.0.114.1", "198.20.0.1"]) {
    assert.equal(
      assertPublicIpAddress(address),
      true,
      `expected ${address} to be allowed`,
    );
  }
});

test("rejects every reserved IPv6 answer", () => {
  const reserved = [
    "::",
    "::1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    // IPv4-mapped addresses are never legitimate DNS answers, even public ones.
    "::ffff:93.184.216.34",
    "64:ff9b::a00:1",
    "64:ff9b:1::1",
    "2002:a00:1::",
    "2002:5d59:8d36::1",
    "2001:0:9abc:5678:1234:5678:0a00:0001",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    // Deprecated site-local (RFC 3879).
    "fec0::1",
    "ff02::1",
    // IANA special-purpose inside the global unicast range.
    "2001:2::1",
    "2001:3::1",
    "2001:10::1",
    "2001:20::1",
    "2001:30::1",
    "2001:4:112::1",
    "2001:1::1",
    "2001:db8::1",
    "2620:4f:8000::1",
    "3fff::1",
    "5f00::1",
    "100::1",
    "100:0:0:1::1",
    "::a00:1",
  ];
  for (const address of reserved) {
    assert.equal(
      assertPublicIpAddress(address),
      false,
      `expected ${address} to be blocked`,
    );
  }
  for (const address of [
    "2606:4700::1111",
    "2001:4860:4860::8888",
    "2620:0:fff::1",
    "3fff:10::1",
    "2400:cb00::1",
  ]) {
    assert.equal(
      assertPublicIpAddress(address),
      true,
      `expected ${address} to be allowed`,
    );
  }
});

test("rejects a lookup answer that contains any reserved address", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [],
    lookupAnswer: () => [PUBLIC, { address: "10.0.0.1", family: 4 }],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "blocked_address",
  );
  assert.equal(transport.requests.length, 0);
});

test("rejects a failed or empty lookup", async () => {
  const deps: FetchUrlDeps = {
    lookup: (_hostname, _options, callback) => callback(new Error("servfail")),
    request: () => {
      throw new Error("no request should be made");
    },
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, deps),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "dns_failure",
  );
  const empty: FetchUrlDeps = {
    lookup: (_hostname, _options, callback) => callback(null, []),
    request: () => {
      throw new Error("no request should be made");
    },
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, empty),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "dns_failure",
  );
});

test("times out while DNS resolution hangs", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [],
    lookupAnswer: () => [PUBLIC],
  };
  const deps: FetchUrlDeps = {
    lookup: () => undefined,
    request: () => {
      throw new Error("no request should be made");
    },
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000, timeoutMs: 20 }, deps),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "timeout",
  );
  assert.equal(transport.requests.length, 0);
});

test("a late DNS answer cannot start a request after the deadline", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [],
    lookupAnswer: () => [PUBLIC],
  };
  const deps: FetchUrlDeps = {
    lookup: (_hostname, _options, callback) => {
      setTimeout(() => callback(null, [PUBLIC]), 60);
    },
    request: () => {
      throw new Error("a request must not be made after the deadline");
    },
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000, timeoutMs: 20 }, deps),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "timeout",
  );
  // Give the late answer time to arrive, then prove it was ignored.
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(transport.requests.length, 0);
});

test("pins the resolved address, keeps the host, and sends no credentials", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-type": "application/pdf" };
        return () => {
          recorded.response.emit("data", Buffer.from("hello handbook"));
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [{ address: "2606:4700::1111", family: 6 }],
  };
  const fetched = await fetchUrl(
    URL_OK,
    { maxBytes: 1000 },
    makeDeps(transport),
  );
  assert.deepEqual(transport.lookups, ["example.com"]);
  const request = transport.requests[0];
  assert.ok(request);
  assert.equal(request.protocol, "https:");
  assert.equal(request.options["hostname"], "example.com");
  assert.equal(request.options["path"], "/handbook.pdf");
  const lookup = request.options["lookup"] as
    | ((
        hostname: string,
        options: unknown,
        callback: (
          error: Error | null,
          address: string,
          family: number,
        ) => void,
      ) => void)
    | undefined;
  assert.ok(lookup, "the request must carry a pinned lookup");
  let pinned = "";
  lookup("example.com", {}, (error, address) => {
    assert.ifError(error);
    pinned = address;
  });
  assert.equal(pinned, "2606:4700::1111");
  const headers = request.options["headers"] as Record<string, string>;
  assert.equal(headers["Cookie"], undefined);
  assert.equal(headers["Authorization"], undefined);
  assert.equal(fetched.bytes.byteLength, "hello handbook".length);
  assert.equal(fetched.contentType, "application/pdf");
});

test("follows redirects and revalidates DNS on every hop", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        assert.equal(recorded.options["hostname"], "example.com");
        recorded.response.statusCode = 302;
        recorded.response.headers = {
          location: "https://docs.example.org/a.pdf",
        };
      },
      (recorded) => {
        assert.equal(recorded.options["hostname"], "docs.example.org");
        assert.equal(recorded.options["path"], "/a.pdf");
        recorded.response.headers = { "content-type": "application/pdf" };
        return () => {
          recorded.response.emit("data", Buffer.from("%PDF-1.4"));
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: (hostname) =>
      hostname === "docs.example.org"
        ? [{ address: "93.184.216.35", family: 4 }]
        : [PUBLIC],
  };
  const fetched = await fetchUrl(
    URL_OK,
    { maxBytes: 1000 },
    makeDeps(transport),
  );
  assert.deepEqual(transport.lookups, ["example.com", "docs.example.org"]);
  assert.equal(transport.requests.length, 2);
  assert.equal(fetched.contentType, "application/pdf");
  assert.equal(fetched.bytes.byteLength, 8);
});

test("rejects an https to http downgrade and destroys the redirect response", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
        recorded.response.headers = { location: "http://example.com/a.pdf" };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "insecure_redirect",
  );
  assert.equal(transport.requests.length, 1);
  assert.equal(transport.requests[0]?.response.destroys, 1);
});

test("rejects a redirect to a reserved address and destroys the response", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
        recorded.response.headers = {
          location: "https://internal.example.org/x",
        };
      },
    ],
    lookupAnswer: (hostname) =>
      hostname === "internal.example.org"
        ? [{ address: "192.168.0.10", family: 4 }]
        : [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "blocked_address",
  );
  assert.equal(transport.requests[0]?.response.destroys, 1);
});

test("rejects a redirect without a location and destroys the response", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError &&
      error.code === "redirect_without_location",
  );
  assert.equal(transport.requests[0]?.response.destroys, 1);
});

test("rejects a redirect to a malformed location and destroys the response", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
        recorded.response.headers = { location: "http://[" };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError &&
      error.code === "redirect_without_location",
  );
  assert.equal(transport.requests[0]?.response.destroys, 1);
});

test("rejects a redirect to credentials and resolves relative locations", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 301;
        recorded.response.headers = {
          location: "https://user:pass@example.com/secret",
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "credentials",
  );
  assert.equal(transport.requests[0]?.response.destroys, 1);

  const relative: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
        recorded.response.headers = { location: "/docs/handbook.md" };
      },
      (recorded) => {
        assert.equal(recorded.options["path"], "/docs/handbook.md");
        recorded.response.headers = { "content-type": "text/markdown" };
        return () => {
          recorded.response.emit("data", Buffer.from("# Handbook"));
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(relative));
  assert.equal(relative.requests.length, 2);
});

test("stops after five redirects and fails the sixth", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: Array.from({ length: 6 }, (_, index) => (recorded) => {
      recorded.response.statusCode = 302;
      recorded.response.headers = {
        location: `https://example.com/hop-${index + 1}`,
      };
    }),
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "too_many_redirects",
  );
  assert.equal(transport.requests.length, 6);
  assert.equal(transport.requests[5]?.response.destroys, 1);
});

test("allows exactly five redirects to a final response", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      ...Array.from(
        { length: 5 },
        (_, index) => (recorded: RecordedRequest) => {
          recorded.response.statusCode = 302;
          recorded.response.headers = {
            location: `https://example.com/hop-${index + 1}`,
          };
        },
      ),
      (recorded) => {
        recorded.response.headers = { "content-type": "text/plain" };
        return () => {
          recorded.response.emit("data", Buffer.from("done"));
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  const fetched = await fetchUrl(
    URL_OK,
    { maxBytes: 1000 },
    makeDeps(transport),
  );
  assert.equal(transport.requests.length, 6);
  assert.equal(fetched.bytes.toString(), "done");
});

test("times out at the single overall deadline when DNS consumes part of it", async () => {
  // Timing is measured from the moment the stalled request starts, not from
  // the start of the test, so scheduler delay under load cannot skew it.
  let requestedAt = 0;
  const transport: Transport = {
    requests: [],
    lookups: [],
    // The stalled request is scripted but never driven to respond.
    script: [
      () => {
        requestedAt = Date.now();
      },
    ],
    lookupAnswer: () => [PUBLIC],
    lookupDelayMs: 250,
  };
  const error = await fetchUrl(
    URL_OK,
    { maxBytes: 1000, timeoutMs: 400 },
    makeDeps(transport),
  ).catch((caught: unknown) => caught);
  const stalled = Date.now() - requestedAt;
  assert.ok(error instanceof FetchUrlError, String(stalled));
  assert.equal(error.code, "timeout");
  // Only ~150ms of the 400ms budget is left after the 250ms lookup. A fresh
  // per-hop budget would keep the stalled request alive for the full ~400ms.
  assert.ok(
    stalled < 300,
    `expected the remaining budget (~150ms) to apply, request lived ${stalled}ms`,
  );
  assert.equal(transport.requests.length, 1);
});

test("times out when the response never arrives", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [() => undefined],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000, timeoutMs: 20 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "timeout",
  );
});

test("rejects a declared content length over the cap without reading the body", async () => {
  let dataEvents = 0;
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-length": "2000" };
        recorded.response.on("data", () => {
          dataEvents++;
        });
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "too_large",
  );
  assert.equal(dataEvents, 0);
});

test("rejects a streamed body over the cap", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-type": "text/plain" };
        return () => {
          recorded.response.emit("data", Buffer.alloc(700));
          recorded.response.emit("data", Buffer.alloc(700));
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "too_large",
  );
});

test("decompresses gzip within the cap and rejects a decompressed overflow", async () => {
  const { gzipSync } = await import("node:zlib");
  const small = gzipSync(Buffer.from("x".repeat(500)));
  const large = gzipSync(Buffer.alloc(4000));
  const ok: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-encoding": "gzip" };
        return () => {
          recorded.response.emit("data", small);
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  const fetched = await fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(ok));
  assert.equal(fetched.bytes.byteLength, 500);

  const overflow: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-encoding": "gzip" };
        return () => {
          recorded.response.emit("data", large);
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(overflow)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "too_large",
  );
});

test("decompresses br and deflate responses", async () => {
  const { brotliCompressSync, deflateSync } = await import("node:zlib");
  const br: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-encoding": "br" };
        return () => {
          recorded.response.emit(
            "data",
            brotliCompressSync(Buffer.from("br body")),
          );
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  assert.equal(
    (await fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(br))).bytes.toString(),
    "br body",
  );
  const deflate: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.headers = { "content-encoding": "deflate" };
        return () => {
          recorded.response.emit(
            "data",
            deflateSync(Buffer.from("deflate body")),
          );
          recorded.response.emit("end");
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  assert.equal(
    (
      await fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(deflate))
    ).bytes.toString(),
    "deflate body",
  );
});

test("maps error statuses to readable failures", async () => {
  for (const statusCode of [404, 403, 500]) {
    const transport: Transport = {
      requests: [],
      lookups: [],
      script: [
        (recorded) => {
          recorded.response.statusCode = statusCode;
        },
      ],
      lookupAnswer: () => [PUBLIC],
    };
    await assert.rejects(
      fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
      (error: unknown) =>
        error instanceof FetchUrlError && error.code === "bad_status",
    );
  }
});

test("fails readably when the response errors mid-stream", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      () => (recorded) => {
        recorded.response.emit("error", new Error("socket reset"));
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(URL_OK, { maxBytes: 1000 }, makeDeps(transport)),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "network",
  );
});

test("never puts the URL in an error message", async () => {
  const secretUrl = "https://example.com/secret?token=hunter2";
  const cases: Transport[] = [
    {
      requests: [],
      lookups: [],
      script: [
        (recorded) => {
          recorded.response.statusCode = 302;
          recorded.response.headers = { location: "http://example.com/x" };
        },
      ],
      lookupAnswer: () => [PUBLIC],
    },
    {
      requests: [],
      lookups: [],
      script: [
        (recorded) => {
          recorded.response.statusCode = 302;
          recorded.response.headers = {
            location: "https://internal.example.org/x",
          };
        },
      ],
      lookupAnswer: (hostname) =>
        hostname === "internal.example.org"
          ? [{ address: "127.0.0.1", family: 4 }]
          : [PUBLIC],
    },
  ];
  for (const transport of cases) {
    const error = await fetchUrl(
      secretUrl,
      { maxBytes: 1000 },
      makeDeps(transport),
    ).catch((caught: unknown) => caught);
    assert.ok(error instanceof FetchUrlError);
    assert.equal(error.message.includes("hunter2"), false);
    assert.equal(error.message.includes("example.com"), false);
  }
});

// The mocked transports above never exercise the real node:http contract.
// Node 24 asks the pinned lookup for all addresses and expects the array
// form; a single-address answer surfaces later as "Invalid IP address:
// undefined". This test pins that contract offline against a local server.
test("the real node transport accepts the pinned lookup's array-form answer", async () => {
  const server = createServer((_request, response) => {
    response.end("ok");
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  try {
    const { port } = server.address() as AddressInfo;
    const options: { all: boolean } = { all: false };
    const body = await new Promise<string>((resolve, reject) => {
      const request = httpRequest({
        hostname: "example.com",
        port,
        path: "/",
        method: "GET",
        lookup: (
          _hostname: string,
          lookupOptions: unknown,
          callback: (
            error: Error | null,
            address: { address: string; family: number }[],
          ) => void,
        ) => {
          options.all =
            (lookupOptions as { all?: boolean } | null)?.all === true;
          callback(null, [{ address: "127.0.0.1", family: 4 }]);
        },
      });
      request.on("response", (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => resolve(Buffer.concat(chunks).toString()));
      });
      request.on("error", reject);
      request.end();
    });
    assert.equal(options.all, true);
    assert.equal(body, "ok");
  } finally {
    server.close();
  }
});

test("a POST sends its method and headers and never follows a redirect", async () => {
  const transport: Transport = {
    requests: [],
    lookups: [],
    script: [
      (recorded) => {
        recorded.response.statusCode = 302;
        recorded.response.headers = {
          location: "https://example.com/elsewhere",
        };
      },
    ],
    lookupAnswer: () => [PUBLIC],
  };
  await assert.rejects(
    fetchUrl(
      URL_OK,
      {
        maxBytes: 1000,
        method: "POST",
        body: "{}",
        headers: { "Idempotency-Key": "run:node:enroll:1" },
      },
      makeDeps(transport),
    ),
    (error: unknown) =>
      error instanceof FetchUrlError && error.code === "too_many_redirects",
  );
  assert.equal(transport.requests.length, 1);
  const headers = transport.requests[0]?.options["headers"] as Record<
    string,
    string
  >;
  assert.equal(transport.requests[0]?.options["method"], "POST");
  assert.equal(headers["Idempotency-Key"], "run:node:enroll:1");
});

test("supports standard HTTP methods for outbound workflow requests", async () => {
  const methods = [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
  ] as const;
  for (const method of methods) {
    const transport: Transport = {
      requests: [],
      lookups: [],
      script: [() => (recorded) => recorded.response.emit("end")],
      lookupAnswer: () => [PUBLIC],
    };
    await fetchUrl(URL_OK, { maxBytes: 1000, method }, makeDeps(transport));
    assert.equal(transport.requests[0]?.options["method"], method);
  }
});
