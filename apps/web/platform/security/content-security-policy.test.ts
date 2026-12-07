import assert from "node:assert/strict";
import { test } from "node:test";
import {
  frameAncestorsDirective,
  widgetContentSecurityPolicy,
} from "./content-security-policy.ts";

test("an unknown widget cannot be framed and cannot load objects", () => {
  const policy = widgetContentSecurityPolicy({ allowedDomains: null });
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /base-uri 'self'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
});

test("development adds eval and the widget's own hosts, not a wildcard frame", () => {
  const policy = widgetContentSecurityPolicy({
    allowedDomains: ["help.example"],
    extraHosts: ["localhost"],
    development: true,
  });
  assert.match(policy, /unsafe-eval/);
  assert.match(policy, /https:\/\/help\.example/);
  assert.match(policy, /http:\/\/localhost:\*/);
  assert.doesNotMatch(policy, /frame-ancestors \*/);
});

test("a nonce drops unsafe-inline scripts and keeps style attributes", () => {
  const policy = widgetContentSecurityPolicy({
    allowedDomains: ["help.example"],
    nonce: "abc+def=",
  });
  assert.match(policy, /nonce-abc\+def=/);
  assert.match(policy, /strict-dynamic/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/);
  assert.match(policy, /style-src 'self' 'unsafe-inline'/);
});

test("a missing domain list does not inherit extra hosts", () => {
  assert.equal(
    frameAncestorsDirective(null, ["localhost"]),
    "frame-ancestors 'none'",
  );
});
