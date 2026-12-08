import assert from "node:assert/strict";
import { test } from "node:test";
import { widgetContentSecurityPolicy } from "../../platform/security/content-security-policy.ts";
import {
  calendarFrameAncestorHosts,
  frameHostOrNull,
  originHostOrNull,
} from "./frame-hosts.ts";

test("an unknown widget has no frame ancestors, so the page can't be framed", () => {
  const hosts = calendarFrameAncestorHosts({
    allowedDomains: null,
    siteHosts: ["site.example"],
    appHost: "app.example.com",
    developmentHosts: ["localhost"],
  });
  assert.equal(hosts, null);
  assert.match(
    widgetContentSecurityPolicy({ allowedDomains: hosts }),
    /frame-ancestors 'none'/,
  );
});

test("allowed domains, verified Sites domains and the app are merged once", () => {
  const hosts = calendarFrameAncestorHosts({
    allowedDomains: ["shop.example", "Shop.Example"],
    siteHosts: ["book.site.example:443", "shop.example"],
    appHost: "app.example.com",
    developmentHosts: [],
  });
  assert.deepEqual(hosts, [
    "shop.example",
    "book.site.example",
    "app.example.com",
  ]);
  const policy = widgetContentSecurityPolicy({ allowedDomains: hosts });
  assert.match(policy, /https:\/\/book\.site\.example /);
  assert.match(policy, /https:\/\/app\.example\.com /);
  assert.doesNotMatch(policy, /frame-ancestors \*/);
});

test("a widget without allowed domains still frames in the app and its own Sites", () => {
  const hosts = calendarFrameAncestorHosts({
    allowedDomains: [],
    siteHosts: [],
    appHost: "app.example.com",
    developmentHosts: [],
  });
  assert.deepEqual(hosts, ["app.example.com"]);
});

test("values that could break out of a CSP source are dropped", () => {
  const hosts = calendarFrameAncestorHosts({
    allowedDomains: ["evil.example; script-src *", "*", "ok.example"],
    siteHosts: ["https://scheme.example", ""],
    appHost: null,
    developmentHosts: ["localhost"],
  });
  assert.deepEqual(hosts, ["ok.example", "localhost"]);
});

test("host helpers normalize case, ports and trailing dots", () => {
  assert.equal(frameHostOrNull("Book.Example.:8080"), "book.example");
  assert.equal(frameHostOrNull("bad host"), null);
  assert.equal(originHostOrNull("http://localhost:3000"), "localhost");
  assert.equal(originHostOrNull("not a url"), null);
  assert.equal(originHostOrNull(undefined), null);
});
