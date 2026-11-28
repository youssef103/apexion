import { test } from "node:test";
import assert from "node:assert/strict";
import { createFixedWindowLimiter, SITE_PUBLIC_LIMITS } from "./rate-limit.ts";

function fakeLimiter() {
  let now = 0;
  const limiter = createFixedWindowLimiter({
    now: () => now,
    limit: 2,
    windowMs: 100,
  });
  return {
    limiter,
    setNow(value: number): void {
      now = value;
    },
  };
}

test("defaults come from SITE_PUBLIC_LIMITS.submit", () => {
  assert.equal(SITE_PUBLIC_LIMITS.submit.limit, 10);
  assert.equal(SITE_PUBLIC_LIMITS.submit.windowMs, 60_000);

  const limiter = createFixedWindowLimiter();
  assert.deepEqual(limiter.check("default-key"), {
    allowed: true,
    remaining: SITE_PUBLIC_LIMITS.submit.limit - 1,
    retryAfterMs: 0,
  });
});

test("the first two requests are allowed with remaining 1 then 0", () => {
  const { limiter } = fakeLimiter();
  assert.deepEqual(limiter.check("key"), {
    allowed: true,
    remaining: 1,
    retryAfterMs: 0,
  });
  assert.deepEqual(limiter.check("key"), {
    allowed: true,
    remaining: 0,
    retryAfterMs: 0,
  });
});

test("the third request is denied with retryAfterMs until the window ends", () => {
  const { limiter } = fakeLimiter();
  limiter.check("key");
  limiter.check("key");
  assert.deepEqual(limiter.check("key"), {
    allowed: false,
    remaining: 0,
    retryAfterMs: 100,
  });
});

test("advancing to the window end allows requests again", () => {
  const { limiter, setNow } = fakeLimiter();
  limiter.check("key");
  limiter.check("key");
  assert.equal(limiter.check("key").allowed, false);

  setNow(100);
  assert.deepEqual(limiter.check("key"), {
    allowed: true,
    remaining: 1,
    retryAfterMs: 0,
  });
});

test("different keys are isolated", () => {
  const { limiter } = fakeLimiter();
  assert.equal(limiter.check("a").allowed, true);
  assert.equal(limiter.check("a").allowed, true);
  assert.equal(limiter.check("a").allowed, false);

  assert.deepEqual(limiter.check("b"), {
    allowed: true,
    remaining: 1,
    retryAfterMs: 0,
  });
});

test("reset clears all windows", () => {
  const { limiter } = fakeLimiter();
  limiter.check("key");
  limiter.check("key");
  assert.equal(limiter.check("key").allowed, false);

  limiter.reset();
  assert.deepEqual(limiter.check("key"), {
    allowed: true,
    remaining: 1,
    retryAfterMs: 0,
  });
});

test("expired state does not leak after advancing far past the window", () => {
  const { limiter, setNow } = fakeLimiter();
  limiter.check("key");
  limiter.check("key");
  assert.equal(limiter.check("key").allowed, false);

  setNow(10_000);
  assert.deepEqual(limiter.check("key"), {
    allowed: true,
    remaining: 1,
    retryAfterMs: 0,
  });
});
