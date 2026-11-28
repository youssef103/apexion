import assert from "node:assert/strict";
import test from "node:test";
import {
  TXT_PREFIX,
  createTxtResolver,
  normalizeSiteDomain,
  txtMatches,
  verificationHost,
  verificationValue,
  verifyDomainTxt,
  type TxtResolver,
} from "./domain-verification.ts";

const TOKEN = "abc123";

test("normalizes case and surrounding whitespace", () => {
  assert.equal(normalizeSiteDomain("  Example.COM  "), "example.com");
  assert.equal(normalizeSiteDomain("EXAMPLE.com"), "example.com");
});

test("strips a leading wildcard", () => {
  assert.equal(normalizeSiteDomain("*.example.com"), "example.com");
  assert.equal(normalizeSiteDomain("*.Example.com"), "example.com");
});

test("strips http, https and scheme-relative schemes", () => {
  assert.equal(normalizeSiteDomain("https://example.com"), "example.com");
  assert.equal(normalizeSiteDomain("http://example.com"), "example.com");
  assert.equal(normalizeSiteDomain("//example.com"), "example.com");
});

test("strips a trailing dot", () => {
  assert.equal(normalizeSiteDomain("example.com."), "example.com");
});

test("strips path, query and fragment", () => {
  assert.equal(normalizeSiteDomain("example.com/some/path"), "example.com");
  assert.equal(normalizeSiteDomain("example.com?a=1"), "example.com");
  assert.equal(normalizeSiteDomain("example.com#section"), "example.com");
  assert.equal(
    normalizeSiteDomain("https://example.com/a?b=1#c"),
    "example.com",
  );
});

test("strips a port", () => {
  assert.equal(normalizeSiteDomain("example.com:8443"), "example.com");
  assert.equal(normalizeSiteDomain("example.com.:443"), "example.com");
  assert.equal(
    normalizeSiteDomain("https://example.com:443/path"),
    "example.com",
  );
});

test("handles combined normalization in one pass", () => {
  assert.equal(
    normalizeSiteDomain("  HTTPS://*.Www.Example.COM.:8443/a/b?x=1#f "),
    "www.example.com",
  );
});

test("returns an empty string for invalid input", () => {
  for (const value of [
    "",
    "   ",
    "example",
    "not a domain",
    "-bad.example.com",
    "bad-.example.com",
    "example..com",
    "example.c",
    "http://",
    "*.",
    ".",
  ]) {
    assert.equal(normalizeSiteDomain(value), "", `expected empty for ${value}`);
  }
});

test("builds the verification host from a normalized domain", () => {
  assert.equal(verificationHost("Example.COM."), `${TXT_PREFIX}.example.com`);
  assert.equal(
    verificationHost("https://*.shop.example.com:443/x"),
    `${TXT_PREFIX}.shop.example.com`,
  );
  assert.equal(verificationHost("bad domain"), "");
});

test("builds the exact verification value", () => {
  assert.equal(
    verificationValue(TOKEN),
    `systemcraft-site-verification=${TOKEN}`,
  );
});

test("matches a single-chunk TXT record", () => {
  assert.equal(txtMatches([[verificationValue(TOKEN)]], TOKEN), true);
});

test("matches a chunked TXT record by joining its chunks", () => {
  assert.equal(
    txtMatches([["systemcraft-site-verification=", "abc", "123"]], TOKEN),
    true,
  );
});

test("matches when any one of several records is correct", () => {
  assert.equal(
    txtMatches([["unrelated=record"], [verificationValue(TOKEN)]], TOKEN),
    true,
  );
});

test("rejects near misses and empty record sets", () => {
  assert.equal(txtMatches([], TOKEN), false);
  assert.equal(txtMatches([[verificationValue("wrong")]], TOKEN), false);
  assert.equal(
    txtMatches([["systemcraft-site-verification:abc123"]], TOKEN),
    false,
  );
  assert.equal(
    txtMatches([["systemcraft-site-verification=abc123 "]], TOKEN),
    false,
  );
  assert.equal(
    txtMatches([["systemcraft-site-verification=abc"]], TOKEN),
    false,
  );
  assert.equal(txtMatches([["other=abc123"]], TOKEN), false);
});

test("a custom resolver is used and its result returned as-is", async () => {
  const resolveTxt: TxtResolver = async (host) => {
    assert.equal(host, `${TXT_PREFIX}.example.com`);
    return [[verificationValue(TOKEN)]];
  };
  assert.deepEqual(
    await createTxtResolver(resolveTxt)(`${TXT_PREFIX}.example.com`),
    [[verificationValue(TOKEN)]],
  );
});

test("resolver errors map to an empty record set", async () => {
  const failing: TxtResolver = async () => {
    throw new Error("ENOTFOUND");
  };
  assert.deepEqual(await createTxtResolver(failing)("example.com"), []);
});

test("verifyDomainTxt returns true when the TXT record matches", async () => {
  const resolveTxt: TxtResolver = async (host) => {
    assert.equal(host, `${TXT_PREFIX}.example.com`);
    return [["systemcraft-site-verification=", TOKEN]];
  };
  assert.equal(
    await verifyDomainTxt({
      domain: "https://*.Example.COM.:443/x",
      token: TOKEN,
      resolveTxt,
    }),
    true,
  );
});

test("verifyDomainTxt returns false when the records do not match", async () => {
  const resolveTxt: TxtResolver = async () => [["unrelated=record"]];
  assert.equal(
    await verifyDomainTxt({ domain: "example.com", token: TOKEN, resolveTxt }),
    false,
  );
});

test("verifyDomainTxt returns false for an invalid domain without resolving", async () => {
  let called = false;
  const resolveTxt: TxtResolver = async () => {
    called = true;
    return [[verificationValue(TOKEN)]];
  };
  assert.equal(
    await verifyDomainTxt({ domain: "not a domain", token: TOKEN, resolveTxt }),
    false,
  );
  assert.equal(called, false);
});

test("verifyDomainTxt returns false when the resolver throws", async () => {
  const resolveTxt: TxtResolver = async () => {
    throw new Error("ENODATA");
  };
  assert.equal(
    await verifyDomainTxt({ domain: "example.com", token: TOKEN, resolveTxt }),
    false,
  );
});
