import assert from "node:assert/strict";
import test from "node:test";
import {
  EMAIL_TEST_SEND_MAX_HTML,
  sendMarketingTestEmailSchema,
} from "./marketing-test-send.ts";

const valid = {
  provider: "brevo",
  to: "me@example.com",
  subject: "Hello",
  html: "<p>Hi</p>",
};

test("accepts a minimal test send and defaults text to null", () => {
  const parsed = sendMarketingTestEmailSchema.parse(valid);
  assert.equal(parsed.text, null);
});

test("rejects bad recipients, empty content and unknown providers", () => {
  for (const bad of [
    { ...valid, to: "not-an-email" },
    { ...valid, to: "a@b.co, c@d.co" },
    { ...valid, subject: "   " },
    { ...valid, html: "" },
    { ...valid, provider: "sendgrid" },
  ]) {
    assert.equal(sendMarketingTestEmailSchema.safeParse(bad).success, false);
  }
});

test("caps html size", () => {
  const big = { ...valid, html: "x".repeat(EMAIL_TEST_SEND_MAX_HTML + 1) };
  assert.equal(sendMarketingTestEmailSchema.safeParse(big).success, false);
  const ok = { ...valid, html: "x".repeat(EMAIL_TEST_SEND_MAX_HTML) };
  assert.equal(sendMarketingTestEmailSchema.safeParse(ok).success, true);
});
