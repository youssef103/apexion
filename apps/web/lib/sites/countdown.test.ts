import assert from "node:assert/strict";
import test from "node:test";
import { countdownRemaining, formatCountdown, normalizeCountdownTemplate } from "./countdown";

test("formatCountdown matches the published tick format", () => {
  const ms = ((3 * 24 + 12) * 3600 + 45 * 60 + 10) * 1000;
  assert.equal(formatCountdown(ms), "3d 12h 45m 10s");
  assert.equal(formatCountdown(1999), "0d 00h 00m 01s");
  assert.equal(formatCountdown(0), "0d 00h 00m 00s");
  assert.equal(formatCountdown(-5000), "0d 00h 00m 00s");
});

test("countdownRemaining clamps ended and invalid deadlines to zero", () => {
  const now = Date.parse("2030-01-01T00:00:00Z");
  assert.equal(countdownRemaining("2030-01-01T00:00:10Z", now), 10_000);
  assert.equal(countdownRemaining("2029-12-31T00:00:00Z", now), 0);
  assert.equal(countdownRemaining("not a date", now), 0);
});

test("normalizeCountdownTemplate falls back to minimalist", () => {
  assert.equal(normalizeCountdownTemplate("ring"), "ring");
  assert.equal(normalizeCountdownTemplate("fancy"), "minimalist");
});
