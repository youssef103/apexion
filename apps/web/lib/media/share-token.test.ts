import assert from "node:assert/strict";
import test from "node:test";
import { hashShareToken, newShareToken, shareUrl } from "./share-token.ts";

test("share tokens are random, URL-safe and hashed before storage", () => {
  const first = newShareToken();
  const second = newShareToken();
  assert.notEqual(first, second);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  const hash = hashShareToken(first);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, first);
  assert.equal(hash, hashShareToken(first));
  assert.notEqual(hash, hashShareToken(second));
});

test("share links are built from the configured origin and encode the token", () => {
  assert.equal(
    shareUrl("https://app.example.com/", "a+b/c"),
    "https://app.example.com/media/shared/a%2Bb%2Fc",
  );
  assert.equal(
    shareUrl(undefined, "token").startsWith(
      "http://localhost:3000/media/shared/",
    ),
    true,
  );
});
