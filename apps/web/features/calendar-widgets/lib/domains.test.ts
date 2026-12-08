import assert from "node:assert/strict";
import test from "node:test";
import { CALENDAR_WIDGET_DOMAINS_MAX } from "@systemcraft/shared";
import { addAllowedDomain, removeAllowedDomain } from "./domains.ts";

test("normalizes a pasted URL to its hostname", () => {
  assert.deepEqual(
    addAllowedDomain([], " https://Shop.Example.com:8080/book?x=1 "),
    {
      ok: true,
      domain: "shop.example.com",
      domains: ["shop.example.com"],
    },
  );
});

test("reports empty, invalid and duplicate input", () => {
  assert.deepEqual(addAllowedDomain([], "   "), { ok: false, reason: "empty" });
  assert.deepEqual(addAllowedDomain([], "not a domain"), {
    ok: false,
    reason: "invalid",
  });
  assert.deepEqual(addAllowedDomain(["example.com"], "https://example.com/"), {
    ok: false,
    reason: "duplicate",
    domain: "example.com",
  });
});

test("stops at the domain limit", () => {
  const full = Array.from(
    { length: CALENDAR_WIDGET_DOMAINS_MAX },
    (_, index) => `site${index}.example.com`,
  );
  assert.deepEqual(addAllowedDomain(full, "another.example.com"), {
    ok: false,
    reason: "limit",
  });
});

test("removes one domain and keeps the rest in order", () => {
  assert.deepEqual(removeAllowedDomain(["a.com", "b.com", "c.com"], "b.com"), [
    "a.com",
    "c.com",
  ]);
});
