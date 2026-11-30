import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { s3ClientOptions } from "@systemcraft/shared/s3-config";
import { readBoundedStream } from "./storage.ts";

test("S3 options preserve browser-upload checksum behavior in either addressing mode", () => {
  const requireEnv = (name: string) => {
    const values: Record<string, string> = {
      AWS_REGION: "us-east-1",
      AWS_ENDPOINT_URL_S3: "https://storage.example.test",
      AWS_ACCESS_KEY_ID: "access-key",
      AWS_SECRET_ACCESS_KEY: "secret-key",
    };
    assert.ok(values[name]);
    return values[name];
  };
  const pathStyle = s3ClientOptions(requireEnv, "true");
  assert.deepEqual(pathStyle, {
    region: "us-east-1",
    endpoint: "https://storage.example.test",
    credentials: { accessKeyId: "access-key", secretAccessKey: "secret-key" },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  assert.deepEqual(s3ClientOptions(requireEnv, "false"), {
    ...pathStyle,
    forcePathStyle: false,
  });
  assert.throws(
    () => s3ClientOptions(requireEnv, "yes"),
    /AWS_S3_FORCE_PATH_STYLE/,
  );
});

/**
 * A fake S3 body that produces one chunk per read request, like a real
 * network stream, and records which chunks were produced.
 */
function fakeBody(sizes: number[]): Readable & { produced: number[] } {
  const body = new Readable({
    read: () => undefined,
  }) as Readable & { produced: number[] };
  body.produced = [];
  let index = 0;
  const originalRead = body._read.bind(body);
  body._read = ((size: unknown) => {
    if (index >= sizes.length) {
      body.push(null);
      return;
    }
    const chunkSize = sizes[index] ?? 0;
    index++;
    body.produced.push(index - 1);
    body.push(Buffer.alloc(chunkSize));
    void size;
    void originalRead;
  }) as typeof body._read;
  return body;
}

test("stops a body that streams past the cap before it is fully read", async () => {
  const body = fakeBody([700, 700, 700, 999_999]);
  const result = await readBoundedStream(body, 1000);
  assert.deepEqual(result, { kind: "too_large", size: 1400 });
  // The body was cancelled the moment the cap was crossed. Node may prefetch
  // one chunk into the buffer, but the over-limit tail was never produced
  // and nothing past the cap was processed.
  assert.ok(
    !body.produced.includes(3),
    "the over-limit tail must never be produced",
  );
  assert.equal(body.destroyed, true);
});

test("reads a body within the cap completely", async () => {
  const body = fakeBody([700, 299, 1]);
  const result = await readBoundedStream(body, 1000);
  assert.equal(result.kind, "ok");
  if (result.kind === "ok") {
    assert.equal(result.bytes.length, 1000);
  }
  assert.deepEqual(body.produced, [0, 1, 2]);
});

test("stops exactly one byte over the cap", async () => {
  const body = fakeBody([1001]);
  const result = await readBoundedStream(body, 1000);
  assert.deepEqual(result, { kind: "too_large", size: 1001 });
});
