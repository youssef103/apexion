import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readBoundedBody,
  WEBHOOK_BODY_MAX_BYTES,
} from "./read-bounded-body.ts";

test("a small body is returned intact", async () => {
  const request = new Request("http://localhost/hook", {
    method: "POST",
    body: '{"ok":true}',
  });
  const result = await readBoundedBody(request, 100);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(new TextDecoder().decode(result.bytes), '{"ok":true}');
});

test("Content-Length above the cap is refused before reading", async () => {
  const request = new Request("http://localhost/hook", {
    method: "POST",
    headers: { "content-length": String(WEBHOOK_BODY_MAX_BYTES + 1) },
    body: "{}",
  });
  const result = await readBoundedBody(request, WEBHOOK_BODY_MAX_BYTES);
  assert.deepEqual(result, { ok: false, reason: "too_large" });
});

test("a stream that exceeds the cap is cancelled", async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("aaaa"));
      controller.enqueue(encoder.encode("bbbb"));
      controller.close();
    },
  });
  const request = new Request("http://localhost/hook", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  const result = await readBoundedBody(request, 5);
  assert.deepEqual(result, { ok: false, reason: "too_large" });
});
