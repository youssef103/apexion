import assert from "node:assert/strict";
import test from "node:test";
import { bookingSelfServiceUrl } from "./booking-self-service-url.ts";

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhIn0.abc123";

test("builds an absolute self-service link from a valid app origin", () => {
  assert.equal(
    bookingSelfServiceUrl("https://app.example.com", TOKEN),
    `https://app.example.com/booking?token=${encodeURIComponent(TOKEN)}`,
  );
  assert.equal(
    bookingSelfServiceUrl("https://app.example.com/", TOKEN),
    `https://app.example.com/booking?token=${encodeURIComponent(TOKEN)}`,
  );
});

test("rejects a missing origin before any link is built", () => {
  assert.throws(() => bookingSelfServiceUrl(undefined, TOKEN));
  assert.throws(() => bookingSelfServiceUrl("", TOKEN));
});

test("rejects origins that are not absolute http(s) URLs", () => {
  assert.throws(() => bookingSelfServiceUrl("/booking", TOKEN));
  assert.throws(() => bookingSelfServiceUrl("app.example.com", TOKEN));
  assert.throws(() => bookingSelfServiceUrl("ftp://app.example.com", TOKEN));
  assert.throws(() => bookingSelfServiceUrl("http://app.example.com", TOKEN), {
    message: "NEXT_PUBLIC_APP_URL must be an https origin.",
  });
});

test("plain http is allowed only for loopback origins outside production", () => {
  // The worktree runs with NEXT_PUBLIC_APP_URL=http://localhost:3000.
  assert.equal(
    bookingSelfServiceUrl("http://localhost:3000", TOKEN),
    `http://localhost:3000/booking?token=${encodeURIComponent(TOKEN)}`,
  );
  assert.equal(
    bookingSelfServiceUrl("http://127.0.0.1:3000", TOKEN),
    `http://127.0.0.1:3000/booking?token=${encodeURIComponent(TOKEN)}`,
  );
  assert.equal(
    bookingSelfServiceUrl("http://[::1]:3000", TOKEN),
    `http://[::1]:3000/booking?token=${encodeURIComponent(TOKEN)}`,
  );
  // Any other http host stays rejected in development.
  assert.throws(() => bookingSelfServiceUrl("http://app.example.com", TOKEN));
});

test("production rejects insecure origins, loopback included", () => {
  const previous = process.env["NODE_ENV"];
  const env = process.env as { NODE_ENV?: string };
  env["NODE_ENV"] = "production";
  try {
    assert.throws(() => bookingSelfServiceUrl("http://localhost:3000", TOKEN), {
      message: "NEXT_PUBLIC_APP_URL must be an https origin.",
    });
    assert.throws(() => bookingSelfServiceUrl("http://app.example.com", TOKEN));
    // https stays fine in production.
    assert.equal(
      bookingSelfServiceUrl("https://app.example.com", TOKEN),
      `https://app.example.com/booking?token=${encodeURIComponent(TOKEN)}`,
    );
  } finally {
    if (previous === undefined) delete env["NODE_ENV"];
    else env["NODE_ENV"] = previous;
  }
});

test("rejects a token-less link (never put an empty code in an invite)", () => {
  assert.throws(() => bookingSelfServiceUrl("https://app.example.com", ""));
});
