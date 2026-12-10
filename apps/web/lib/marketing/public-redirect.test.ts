import assert from "node:assert/strict";
import test from "node:test";
import {
  attributionCookie,
  clientIpFrom,
  isAutomatedRequest,
  readCookie,
  resolveSameOriginTarget,
} from "./public-redirect.ts";

const ORIGIN = "https://app.example.com";

test("resolveSameOriginTarget keeps same-origin paths and queries", () => {
  assert.equal(resolveSameOriginTarget("/pricing?x=1#a", ORIGIN), `${ORIGIN}/pricing?x=1#a`);
  assert.equal(resolveSameOriginTarget(null, ORIGIN), `${ORIGIN}/`);
});

test("resolveSameOriginTarget blocks open-redirect tricks", () => {
  const evil = [
    "//evil.com",
    "/\\evil.com",
    "/%09/evil.com", // encoded tab: browsers strip it, making //evil.com
    "/\t/evil.com",
    "/\r\n/evil.com",
    "/%0d%0a/evil.com",
    "/%5cevil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "evil.com",
    "/%2f/evil.com",
    "/" + "a".repeat(3000),
  ];
  for (const to of evil) {
    assert.equal(resolveSameOriginTarget(to, ORIGIN), `${ORIGIN}/`, to);
  }
});

test("isAutomatedRequest flags previews, prefetch and bots but not browsers", () => {
  const browser = new Headers({
    "user-agent": "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15",
  });
  assert.equal(isAutomatedRequest(browser), false);
  assert.equal(isAutomatedRequest(new Headers({ ...Object.fromEntries(browser), purpose: "prefetch" })), true);
  assert.equal(isAutomatedRequest(new Headers({ ...Object.fromEntries(browser), "sec-purpose": "prefetch;prerender" })), true);
  assert.equal(isAutomatedRequest(new Headers({ "user-agent": "Slackbot-LinkExpanding 1.0" })), true);
  assert.equal(isAutomatedRequest(new Headers({ "user-agent": "facebookexternalhit/1.1" })), true);
  assert.equal(isAutomatedRequest(new Headers()), true);
});

test("attributionCookie is Lax + HttpOnly and Secure only in production", () => {
  const prod = attributionCookie("ab-12", 86400, true);
  assert.match(prod, /SameSite=Lax/);
  assert.match(prod, /HttpOnly/);
  assert.match(prod, /Secure/);
  assert.doesNotMatch(attributionCookie("ab-12", 86400, false), /Secure/);
});

test("clientIpFrom uses the first forwarded address", () => {
  assert.equal(clientIpFrom(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" })), "1.2.3.4");
  assert.equal(clientIpFrom(new Headers()), "unknown");
});

test("attributionCookie can carry the campaign code under am_cid", () => {
  const cookie = attributionCookie("0199aaaa-0000-7000-8000-000000000001", 60, false, "am_cid");
  assert.match(cookie, /^am_cid=0199aaaa-0000-7000-8000-000000000001;/);
});

test("readCookie finds one cookie and tolerates junk", () => {
  assert.equal(readCookie("a=1; am_cid=abc; b=2", "am_cid"), "abc");
  assert.equal(readCookie("am_cid_x=1", "am_cid"), null);
  assert.equal(readCookie(null, "am_cid"), null);
  assert.equal(readCookie("am_cid=%E0%A4%A", "am_cid"), null);
});
