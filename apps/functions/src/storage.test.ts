import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { readBoundedStream } from "./storage.ts";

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
