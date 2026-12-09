import assert from "node:assert/strict";
import test from "node:test";
import {
  failFromResponse,
  MailboxProviderError,
  statusFailure,
} from "./types.ts";

test("quota and rate-limit 403s are not a revoked login", () => {
  assert.equal(statusFailure(403, "userRateLimitExceeded"), "rate_limit");
  assert.equal(statusFailure(403, "dailyLimitExceeded"), "rate_limit");
  assert.equal(statusFailure(403, "insufficientPermissions"), "auth");
  assert.equal(statusFailure(401), "auth");
  assert.equal(statusFailure(429), "rate_limit");
  assert.equal(statusFailure(503), "temporary");
  assert.equal(statusFailure(400), "permanent");
});

test("a provider error keeps its code but never its raw body", async () => {
  const response = Response.json(
    {
      error: {
        code: 403,
        message: "secret-ish detail about the account",
        errors: [{ reason: "dailyLimitExceeded" }],
      },
    },
    { status: 403 },
  );
  await assert.rejects(
    failFromResponse(response, "Sending through Gmail"),
    (error) => {
      assert.ok(error instanceof MailboxProviderError);
      assert.equal(error.kind, "rate_limit");
      assert.equal(
        error.message,
        "Sending through Gmail failed (403: 403, dailyLimitExceeded).",
      );
      return true;
    },
  );
});
