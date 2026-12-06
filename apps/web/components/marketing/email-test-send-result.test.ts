import assert from "node:assert/strict";
import test from "node:test";
import {
  describeTestSend,
  testSendRecipient,
} from "./email-test-send-result.ts";

test("sent is the only success", () => {
  assert.deepEqual(describeTestSend({ status: "sent" }), { ok: true });
});

test("each failure maps to its own translation key", () => {
  const keys = (
    [
      { status: "recipient_not_allowed" },
      { status: "rate_limited", retryAfterSeconds: 61 },
      { status: "simulated" },
      { status: "unsupported", message: "x" },
      { status: "failed", message: "bad key" },
    ] as const
  ).map((result) => {
    const outcome = describeTestSend(result);
    assert.equal(outcome.ok, false);
    return outcome.ok ? "" : outcome.key;
  });
  assert.equal(new Set(keys).size, 5);
});

test("retry time rounds up to whole minutes and the provider message passes through", () => {
  const limited = describeTestSend({
    status: "rate_limited",
    retryAfterSeconds: 61,
  });
  assert.deepEqual(limited.ok ? null : limited.values, { minutes: 2 });
  const failed = describeTestSend({ status: "failed", message: "bad key" });
  assert.deepEqual(failed.ok ? null : failed.values, { message: "bad key" });
});

test("the account email is used and locked whenever it is known", () => {
  assert.deepEqual(testSendRecipient(" me@example.com ", "other@example.com"), {
    address: "me@example.com",
    locked: true,
  });
});

test("without an account email the typed address is used", () => {
  assert.deepEqual(testSendRecipient(undefined, " a@b.co "), {
    address: "a@b.co",
    locked: false,
  });
  assert.deepEqual(testSendRecipient("  ", "a@b.co"), {
    address: "a@b.co",
    locked: false,
  });
});
